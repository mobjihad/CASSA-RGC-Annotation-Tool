import { Types } from 'mongoose';
import { Catalog, ICatalog } from '../models/Catalog';
import { AstronomyObject, IAstronomyObject, buildAstronomyObjectId } from '../models/AstronomyObject';
import { ObjectType } from '../models/ObjectType';
import { ReviewEvent } from '../models/ReviewEvent';

const CONFUSED_TYPE_NAME = 'Confused';

let cachedConfusedTypeId: Types.ObjectId | null = null;
async function confusedTypeId(): Promise<Types.ObjectId | null> {
  if (cachedConfusedTypeId) return cachedConfusedTypeId;
  const t = await ObjectType.findOne({ name: CONFUSED_TYPE_NAME });
  cachedConfusedTypeId = t ? t._id : null;
  return cachedConfusedTypeId;
}

export async function isConfusedTypeId(typeId: string): Promise<boolean> {
  const id = await confusedTypeId();
  return !!id && String(id) === String(typeId);
}

async function ensureConfusedCard(sourceCatalogId: Types.ObjectId, roundNumber: number, sourceRoot: ICatalog, fromCatalog: ICatalog): Promise<ICatalog> {
  const existing = await Catalog.findOne({ sourceCatalogId, kind: 'confused', roundNumber });
  if (existing) return existing;

  const confTypeId = await confusedTypeId();
  if (!confTypeId) throw new Error('Confused ObjectType is not seeded');

  const parent = roundNumber === 1 ? null : await Catalog.findOne({ sourceCatalogId, kind: 'confused', roundNumber: roundNumber - 1 });
  const created = await Catalog.create({
    name: `${sourceRoot.name} (Confused)`,
    baseTypeId: confTypeId,
    csvPath: sourceRoot.csvPath,
    imagePath: sourceRoot.imagePath,
    outputPath: fromCatalog.outputPath ?? '',
    kind: 'confused',
    roundNumber,
    parentCatalogId: parent?._id ?? null,
    sourceCatalogId,
    // Inherit reviewer list from originating catalog so the same people continue.
    reviewerIds: [...(fromCatalog.reviewerIds ?? [])]
  });
  await ReviewEvent.create({
    actorRole: 'System',
    eventType: 'confused_card_spawned',
    catalogId: created._id,
    payload: { sourceCatalogId: String(sourceCatalogId), roundNumber }
  });
  return created;
}

export async function enrollInConfusedCard(obj: IAstronomyObject, fromCatalog: ICatalog, actor: { id: Types.ObjectId; role: string }): Promise<void> {
  const sourceCatalogId = fromCatalog.sourceCatalogId ?? fromCatalog._id;
  const targetRound = fromCatalog.kind === 'confused' ? fromCatalog.roundNumber + 1 : 1;

  const root = await Catalog.findById(sourceCatalogId);
  if (!root) return;

  const card = await ensureConfusedCard(sourceCatalogId, targetRound, root, fromCatalog);
  const newDocId = buildAstronomyObjectId(card._id, obj.objectId);
  await AstronomyObject.updateOne(
    { _id: newDocId },
    {
      $setOnInsert: {
        _id: newDocId,
        objectId: obj.objectId,
        catalogId: card._id,
        csvData: obj.csvData,
        status: 'Unreviewed'
      }
    },
    { upsert: true }
  );

  await ReviewEvent.create({
    actorId: actor.id,
    actorRole: actor.role === 'Admin' ? 'Admin' : 'Supervisor',
    eventType: 'confused_object_enrolled',
    catalogId: card._id,
    objectDocId: newDocId,
    objectId: obj.objectId,
    payload: { fromCatalogId: String(fromCatalog._id), confusedRound: targetRound }
  });
}
