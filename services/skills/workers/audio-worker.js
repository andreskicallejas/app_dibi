/**
 * audio-worker.js
 * Worker thread para procesamiento paralelo de audio en reuniones.
 *
 * Se lanza por ResumenMeet al iniciar una sesión.
 * Escucha mensajes del hilo principal:
 *   { action: 'audio_chunk', data: <base64>, language: 'es' }
 *   { action: 'stop' }
 *
 * Emite mensajes al hilo principal:
 *   { status: 'started' | 'processing' | 'saved' | 'heartbeat' | 'stopped', ... }
 */

'use strict';

const { workerData, parentPort } = require('worker_threads');
const fs   = require('fs');
const path = require('path');

const { session_id, db_file } = workerData;

// ── estado ────────────────────────────────────────────────────────────────

let chunkIndex = 0;
let isRunning  = true;

// ── helpers ───────────────────────────────────────────────────────────────

function saveTranscriptToDB(text) {
  try {
    const Database = require('better-sqlite3');
    const db = new Database(db_file);
    db.exec(`
      CREATE TABLE IF NOT EXISTS meet_transcripts (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        text       TEXT NOT NULL,
        timestamp  TEXT NOT NULL,
        chunk_idx  INTEGER DEFAULT 0
      );
    `);
    db.prepare(`INSERT INTO meet_transcripts (session_id, text, timestamp, chunk_idx) VALUES (?, ?, ?, ?)`)
      .run(session_id, text, new Date().toISOString(), ++chunkIndex);
    db.close();
    return true;
  } catch (err) {
    parentPort.postMessage({ status: 'error', session_id, message: err.message });
    return false;
  }
}

async function transcribeChunk(audioBase64, language = 'es') {
  const OPENAI_KEY = process.env.OPENAI_API_KEY;
  if (!OPENAI_KEY) {
    parentPort.postMessage({ status: 'no_api_key', session_id });
    return null;
  }

  try {
    const axios    = require('axios');
    const FormData = require('form-data');

    const buffer = Buffer.from(audioBase64, 'base64');
    const form   = new FormData();
    form.append('file', buffer, { filename: 'chunk.webm', contentType: 'audio/webm' });
    form.append('model', 'whisper-1');
    form.append('language', language);

    const { data } = await axios.post(
      'https://api.openai.com/v1/audio/transcriptions',
      form,
      { headers: { ...form.getHeaders(), Authorization: `Bearer ${OPENAI_KEY}` } }
    );

    return (data.text || '').trim();
  } catch (err) {
    parentPort.postMessage({ status: 'transcription_error', session_id, message: err.message });
    return null;
  }
}

// ── ciclo principal ───────────────────────────────────────────────────────

parentPort.postMessage({ status: 'started', session_id, pid: process.pid });

// Heartbeat cada 30 s para confirmar que el worker sigue vivo
const heartbeat = setInterval(() => {
  if (isRunning) {
    parentPort.postMessage({ status: 'heartbeat', session_id, chunks: chunkIndex, ts: new Date().toISOString() });
  }
}, 30_000);

// Escucha mensajes del hilo principal
parentPort.on('message', async (msg) => {
  if (!isRunning) return;

  switch (msg.action) {
    case 'audio_chunk': {
      parentPort.postMessage({ status: 'processing', session_id, chunkIndex });

      const text = await transcribeChunk(msg.data, msg.language || 'es');
      if (text) {
        const saved = saveTranscriptToDB(text);
        parentPort.postMessage({ status: 'saved', session_id, chunkIndex, text, saved });
      }
      break;
    }

    case 'stop': {
      isRunning = false;
      clearInterval(heartbeat);
      parentPort.postMessage({ status: 'stopped', session_id, totalChunks: chunkIndex });
      process.exit(0);
      break;
    }

    default:
      parentPort.postMessage({ status: 'unknown_action', session_id, action: msg.action });
  }
});

// Limpieza ante señales inesperadas
process.on('SIGTERM', () => {
  clearInterval(heartbeat);
  process.exit(0);
});
