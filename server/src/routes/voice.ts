import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { VOICE_DIR } from '../config.js';
import { randomId } from '../crypto.js';
import { logUsage } from '../db.js';
import { ApiError, asyncRoute } from '../errors.js';
import { authRequired } from '../auth.js';
import { listVoices, synthesize, transcribe, voiceStatus } from '../providers/voice.js';

export const voiceRouter = Router();
voiceRouter.use(authRequired);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

voiceRouter.get('/status', (req, res) => res.json(voiceStatus(req.user!.id)));
voiceRouter.get('/voices', asyncRoute(async (req, res) => res.json(await listVoices(req.user!.id))));

voiceRouter.post('/transcribe', upload.single('audio'), asyncRoute(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'No audio uploaded. Use field name "audio".', 'no_audio');
  const language = String(req.body?.language || 'en').slice(0, 10);
  const result = await transcribe(req.user!.id, req.file.buffer, req.file.mimetype, language);
  logUsage(req.user!.id, 'stt', language, result.provider);
  res.json(result);
}));

voiceRouter.post('/synthesize', asyncRoute(async (req, res) => {
  const body = z.object({ text: z.string().min(1).max(5000), voice: z.string().optional(), language: z.string().optional() }).parse(req.body);
  const result = await synthesize(req.user!.id, body.text, body.voice, body.language || 'en');
  logUsage(req.user!.id, 'tts', body.text.slice(0, 120), result.provider);
  res.json(result);
}));

voiceRouter.get('/audio/:id', asyncRoute(async (req, res) => {
  if (!/^[a-zA-Z0-9_-]+$/.test(req.params.id)) throw new ApiError(400, 'Invalid audio id.', 'invalid_id');
  const file = path.join(VOICE_DIR, `${req.params.id}.mp3`);
  try {
    const stat = await fs.stat(file);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', String(stat.size));
    res.sendFile(file);
  } catch {
    throw new ApiError(404, 'Audio not found.', 'not_found');
  }
}));
