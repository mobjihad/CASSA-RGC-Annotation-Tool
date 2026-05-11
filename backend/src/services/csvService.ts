import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse';
import { Types } from 'mongoose';
import { Catalog } from '../models/Catalog';
import { AstronomyObject, buildAstronomyObjectId } from '../models/AstronomyObject';
import { ReviewEvent } from '../models/ReviewEvent';
import { logger } from '../utils/logger';

export async function ingestCatalog(catalogId: string): Promise<{ inserted: number; skippedMissing: number }> {
  const catalog = await Catalog.findById(catalogId);
  if (!catalog) throw new Error('catalog not found');

  if (!fs.existsSync(catalog.csvPath)) throw new Error(`csv not found: ${catalog.csvPath}`);
  if (!fs.existsSync(catalog.imagePath)) throw new Error(`image dir not found: ${catalog.imagePath}`);

  const parser = fs.createReadStream(catalog.csvPath).pipe(parse({ columns: true, trim: true, skip_empty_lines: true }));

  let inserted = 0;
  let skippedMissing = 0;
  const ops: Promise<unknown>[] = [];

  for await (const row of parser) {
    const record = row as Record<string, string>;
    const idKey = Object.keys(record)[0];
    const id = String(record[idKey]).trim();
    if (!id) continue;

    const imgFile = path.join(catalog.imagePath, `${id}.png`);
    if (!fs.existsSync(imgFile)) { skippedMissing++; continue; }

    const docId = buildAstronomyObjectId(catalog._id, id);
    ops.push(
      AstronomyObject.updateOne(
        { _id: docId },
        {
          $setOnInsert: {
            _id: docId,
            objectId: id,
            catalogId: catalog._id,
            csvData: record,
            status: 'Unreviewed'
          }
        },
        { upsert: true }
      )
    );
    inserted++;
    if (ops.length >= 200) { await Promise.all(ops); ops.length = 0; }
  }
  if (ops.length) await Promise.all(ops);

  logger.info(`ingested catalog ${catalog.name}: ${inserted} inserted, ${skippedMissing} skipped (no image)`);
  return { inserted, skippedMissing };
}

export async function spawnNextRound(
  catalogId: string,
  opts: { reviewerIds?: Types.ObjectId[]; outputPath?: string } = {}
): Promise<{ catalogId: string; roundNumber: number }> {
  const parent = await Catalog.findById(catalogId);
  if (!parent) throw new Error('catalog not found');

  const sibling = await Catalog.create({
    name: parent.name,
    baseTypeId: parent.baseTypeId,
    csvPath: parent.csvPath,
    imagePath: parent.imagePath,
    outputPath: opts.outputPath ?? parent.outputPath ?? '',
    kind: parent.kind,
    roundNumber: parent.roundNumber + 1,
    parentCatalogId: parent._id,
    sourceCatalogId: parent.sourceCatalogId ?? parent._id,
    reviewerIds: opts.reviewerIds && opts.reviewerIds.length > 0 ? opts.reviewerIds : parent.reviewerIds
  });

  await ingestCatalog(String(sibling._id));

  await ReviewEvent.create({
    actorRole: 'System',
    eventType: 'round_spawned',
    catalogId: sibling._id,
    payload: { parentCatalogId: String(parent._id), newRoundNumber: sibling.roundNumber }
  });

  return { catalogId: String(sibling._id), roundNumber: sibling.roundNumber };
}
