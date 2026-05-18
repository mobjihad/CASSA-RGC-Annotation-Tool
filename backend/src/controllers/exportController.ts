import { Response } from 'express';
import { AuthedRequest } from '../middlewares/authMiddleware';
import { bucketRows, exportOverview, writeCatalogCsv, buildCatalogCsv } from '../services/exportService';

export async function overview(_req: AuthedRequest, res: Response): Promise<void> {
  res.json(await exportOverview());
}

export async function rows(req: AuthedRequest, res: Response): Promise<void> {
  const { catalogId, typeName } = req.params;
  const page = Math.max(0, parseInt(String(req.query.page ?? '0'), 10) || 0);
  const pageSize = Math.min(200, Math.max(1, parseInt(String(req.query.pageSize ?? '20'), 10) || 20));
  const search = String(req.query.search ?? '');
  res.json(await bucketRows({ catalogId, finalTypeName: decodeURIComponent(typeName), page, pageSize, search }));
}

export async function cardRows(req: AuthedRequest, res: Response): Promise<void> {
  const { catalogId } = req.params;
  const page = Math.max(0, parseInt(String(req.query.page ?? '0'), 10) || 0);
  const pageSize = Math.min(200, Math.max(1, parseInt(String(req.query.pageSize ?? '20'), 10) || 20));
  const search = String(req.query.search ?? '');
  res.json(await bucketRows({ catalogId, page, pageSize, search }));
}

export async function exportCard(req: AuthedRequest, res: Response): Promise<void> {
  const { catalogId } = req.params;
  try {
    const built = await writeCatalogCsv(catalogId);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${built.filename}"`);
    res.setHeader('X-Saved-Path', built.savedPath);
    res.send(built.csv);
  } catch (err) {
    const msg = (err as Error).message ?? 'export failed';
    res.status(400).json({ error: msg });
  }
}

export async function downloadCard(req: AuthedRequest, res: Response): Promise<void> {
  const { catalogId } = req.params;
  const built = await buildCatalogCsv(catalogId);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${built.filename}"`);
  res.send(built.csv);
}

/**
 * Build the CSV, save it to the catalog's outputPath, then stream it as a download.
 */
export async function exportBucket(req: AuthedRequest, res: Response): Promise<void> {
  const { catalogId, typeName } = req.params;
  try {
    const built = await writeCatalogCsv(catalogId, decodeURIComponent(typeName));
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${built.filename}"`);
    res.setHeader('X-Saved-Path', built.savedPath);
    res.send(built.csv);
  } catch (err) {
    const msg = (err as Error).message ?? 'export failed';
    res.status(400).json({ error: msg });
  }
}

/**
 * Download-only (no disk write) — used as a fallback if outputPath is empty.
 */
export async function downloadBucket(req: AuthedRequest, res: Response): Promise<void> {
  const { catalogId, typeName } = req.params;
  const built = await buildCatalogCsv(catalogId, decodeURIComponent(typeName));
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${built.filename}"`);
  res.send(built.csv);
}
