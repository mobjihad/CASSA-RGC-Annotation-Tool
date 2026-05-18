import fs from 'fs';
import path from 'path';
import { stringify } from 'csv-stringify/sync';
import { Catalog } from '../models/Catalog';
import { AstronomyObject } from '../models/AstronomyObject';
import { ObjectType } from '../models/ObjectType';
import { Annotation } from '../models/Annotation';
import { User } from '../models/User';

interface BuiltCsv { filename: string; csv: string; rows: number; }

function timestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function sanitize(s: string): string {
  return s.replace(/[^A-Za-z0-9._-]+/g, '_');
}

export async function buildCatalogCsv(catalogId: string, finalTypeName?: string): Promise<BuiltCsv> {
  const catalog = await Catalog.findById(catalogId).populate('baseTypeId');
  if (!catalog) throw new Error('catalog not found');

  const types = await ObjectType.find();
  const typeNameById = new Map(types.map((t) => [String(t._id), t.name]));

  const objects = await AstronomyObject.find({ catalogId: catalog._id, status: 'Done' })
    .sort({ createdAt: 1 });

  // Fetch every researcher annotation for this catalogue in one query, group by object.
  const annotations = await Annotation.find({
    catalogId: catalog._id,
    authorRole: 'Researcher'
  }).sort({ createdAt: 1 }).lean();

  const userIds = [...new Set(annotations.map((a) => String(a.authorId)))];
  const users = await User.find({ _id: { $in: userIds } }, 'username').lean();
  const usernameById = new Map(users.map((u) => [String(u._id), u.username]));

  const annsByObj = new Map<string, typeof annotations>();
  for (const a of annotations) {
    const arr = annsByObj.get(a.objectDocId) ?? [];
    arr.push(a);
    annsByObj.set(a.objectDocId, arr);
  }

  const rows: Record<string, unknown>[] = [];
  for (const o of objects) {
    if (!o.finalTypeId) continue;
    const finalName = typeNameById.get(String(o.finalTypeId)) ?? '';
    if (finalTypeName && finalName !== finalTypeName) continue;
    const core = o.finalCoordinates?.core ?? null;
    const tail1 = o.finalCoordinates?.tail1 ?? null;
    const tail2 = o.finalCoordinates?.tail2 ?? null;

    const objAnns = annsByObj.get(String(o._id)) ?? [];
    const annotationsJson = JSON.stringify(objAnns.map((a) => ({
      researcher: usernameById.get(String(a.authorId)) ?? '?',
      type: typeNameById.get(String(a.proposedTypeId)) ?? '?',
      core: a.coordinates?.core ? [a.coordinates.core.x, a.coordinates.core.y] : null,
      tail1: a.coordinates?.tail1 ? [a.coordinates.tail1.x, a.coordinates.tail1.y] : null,
      tail2: a.coordinates?.tail2 ? [a.coordinates.tail2.x, a.coordinates.tail2.y] : null,
      angle: a.openingAngle,
      at: a.createdAt.toISOString()
    })));

    const voteBreakdown = (o.aggregate?.voteBreakdown ?? [])
      .map((v) => `${typeNameById.get(String(v.typeId)) ?? '?'}:${v.count}`)
      .join('|');

    rows.push({
      ...(o.csvData as Record<string, unknown>),
      final_type: finalName,
      core_x: core?.x ?? '',
      core_y: core?.y ?? '',
      tail1_x: tail1?.x ?? '',
      tail1_y: tail1?.y ?? '',
      tail2_x: tail2?.x ?? '',
      tail2_y: tail2?.y ?? '',
      opening_angle_deg: o.finalOpeningAngle ?? '',
      supervisor_comment: o.supervisorComment ?? '',
      supervisor_used_average: o.supervisorUsedAverage ? '1' : '0',
      researcher_count: o.aggregate?.contributorCount ?? objAnns.length,
      vote_breakdown: voteBreakdown,
      is_tie: o.aggregate?.isTie ? '1' : '0',
      tail_count_mismatch: o.aggregate?.tailCountMismatch ? '1' : '0',
      annotations_json: annotationsJson
    });
  }

  const headers = rows.length ? Object.keys(rows[0]) : ['id', 'final_type'];
  const csv = stringify(rows, { header: true, columns: headers });

  const stem = sanitize(`${catalog.name}_R${catalog.roundNumber}${finalTypeName ? '_' + finalTypeName : '_full'}`);
  return { filename: `${stem}_${timestamp()}.csv`, csv, rows: rows.length };
}

/**
 * Build the CSV, write it into `catalog.outputPath`, and return both the bytes and the saved path.
 * Throws if outputPath is missing or unwritable.
 */
export async function writeCatalogCsv(catalogId: string, finalTypeName?: string): Promise<BuiltCsv & { savedPath: string }> {
  const catalog = await Catalog.findById(catalogId);
  if (!catalog) throw new Error('catalog not found');
  if (!catalog.outputPath) throw new Error('No output path configured for this catalogue. Set one on the Paths page.');

  const built = await buildCatalogCsv(catalogId, finalTypeName);

  await fs.promises.mkdir(catalog.outputPath, { recursive: true });
  const savedPath = path.join(catalog.outputPath, built.filename);
  await fs.promises.writeFile(savedPath, built.csv, 'utf8');

  return { ...built, savedPath };
}

/**
 * Per-catalog × per-finalType bucket overview. Used by the Export tab.
 */
export async function exportOverview(): Promise<Array<{
  catalogId: string;
  name: string;
  roundNumber: number;
  kind: string;
  outputPath: string;
  baseTypeName: string | null;
  totalResolved: number;
  buckets: Array<{ finalTypeId: string; finalTypeName: string; count: number }>;
}>> {
  const catalogs = await Catalog.find().populate('baseTypeId').lean();
  const types = await ObjectType.find().lean();
  const typeNameById = new Map(types.map((t) => [String(t._id), t.name]));

  return Promise.all(catalogs.map(async (c) => {
    const groups = await AstronomyObject.aggregate<{ _id: { typeId: string }; count: number }>([
      { $match: { catalogId: c._id, status: 'Done', finalTypeId: { $ne: null } } },
      { $group: { _id: { typeId: '$finalTypeId' }, count: { $sum: 1 } } }
    ]);
    const buckets = groups
      .map((b) => ({ finalTypeId: String(b._id.typeId), finalTypeName: typeNameById.get(String(b._id.typeId)) ?? '?', count: b.count }))
      .sort((a, b) => b.count - a.count);
    const totalResolved = buckets.reduce((s, b) => s + b.count, 0);
    const baseTypeName = c.baseTypeId && typeof c.baseTypeId === 'object' && 'name' in c.baseTypeId ? (c.baseTypeId as { name: string }).name : null;
    return {
      catalogId: String(c._id),
      name: c.name,
      roundNumber: c.roundNumber,
      kind: c.kind,
      outputPath: c.outputPath ?? '',
      baseTypeName,
      totalResolved,
      buckets
    };
  }));
}

interface BucketRowsArgs {
  catalogId: string;
  finalTypeName?: string;
  page: number;
  pageSize: number;
  search: string;
}

export interface BucketRow {
  id: string;
  objectId: string;
  csvData: Record<string, unknown>;
  finalTypeId: string | null;
  finalTypeName: string | null;
  finalCoordinates: {
    core: { x: number; y: number } | null;
    tail1: { x: number; y: number } | null;
    tail2: { x: number; y: number } | null;
  } | null;
  finalOpeningAngle: number | null;
  supervisorComment: string | null;
}

export async function bucketRows({ catalogId, finalTypeName, page, pageSize, search }: BucketRowsArgs): Promise<{
  total: number;
  rows: BucketRow[];
}> {
  const types = await ObjectType.find();
  const typeIdByName = new Map(types.map((t) => [t.name, String(t._id)]));
  const typeNameById = new Map(types.map((t) => [String(t._id), t.name]));

  const filter: Record<string, unknown> = { catalogId, status: 'Done' };
  if (finalTypeName) {
    const typeId = typeIdByName.get(finalTypeName);
    if (!typeId) return { total: 0, rows: [] };
    filter.finalTypeId = typeId;
  }
  if (search.trim()) {
    const safe = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.objectId = new RegExp(safe, 'i');
  }
  const total = await AstronomyObject.countDocuments(filter);
  const rows = await AstronomyObject.find(filter)
    .sort({ createdAt: 1 })
    .skip(page * pageSize)
    .limit(pageSize)
    .lean();
  return {
    total,
    rows: rows.map((o) => ({
      id: o._id,
      objectId: o.objectId,
      csvData: o.csvData as Record<string, unknown>,
      finalTypeId: o.finalTypeId ? String(o.finalTypeId) : null,
      finalTypeName: o.finalTypeId ? (typeNameById.get(String(o.finalTypeId)) ?? null) : null,
      finalCoordinates: o.finalCoordinates
        ? {
            core: o.finalCoordinates.core ?? null,
            tail1: o.finalCoordinates.tail1 ?? null,
            tail2: o.finalCoordinates.tail2 ?? null
          }
        : null,
      finalOpeningAngle: o.finalOpeningAngle,
      supervisorComment: o.supervisorComment
    }))
  };
}

// Retained for the legacy supervisor route during transition.
export async function exportCatalogCsv(catalogId: string, finalTypeName?: string): Promise<{ filename: string; csv: string }> {
  const { filename, csv } = await buildCatalogCsv(catalogId, finalTypeName);
  return { filename, csv };
}
