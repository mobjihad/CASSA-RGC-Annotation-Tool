import fs from 'fs';
import path from 'path';
import { Response } from 'express';
import { AstronomyObject } from '../models/AstronomyObject';
import { Catalog } from '../models/Catalog';

export async function streamObjectPng(objectDocId: string, res: Response): Promise<void> {
  const obj = await AstronomyObject.findById(objectDocId);
  if (!obj) { res.status(404).json({ error: 'object not found' }); return; }
  const catalog = await Catalog.findById(obj.catalogId);
  if (!catalog) { res.status(404).json({ error: 'catalog not found' }); return; }

  const file = path.join(catalog.imagePath, `${obj.objectId}.png`);
  const resolved = path.resolve(file);
  if (!resolved.startsWith(path.resolve(catalog.imagePath))) { res.status(400).json({ error: 'bad path' }); return; }
  if (!fs.existsSync(resolved)) { res.status(404).json({ error: 'image missing' }); return; }

  res.type('image/png');
  fs.createReadStream(resolved).pipe(res);
}
