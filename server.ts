import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GeminiConfigError,
  explainDoubt,
  generateBaseBridgeLesson,
  generateCondensedReview,
  generateHandbookMethod06,
  gradeEssay,
  parseStudyCommand,
} from './server/geminiService';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  function sendError(res: express.Response, err: unknown) {
    if (err instanceof GeminiConfigError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status) || 500
        : 500;
    const message =
      err instanceof Error
        ? err.message
        : 'Erro inesperado ao consultar o serviço de tutoria.';
    res.status(status).json({ error: message });
  }

  app.post('/api/gemini/session-parse', async (req, res) => {
    try {
      const { command, activeFronts } = req.body ?? {};
      if (typeof command !== 'string' || !command.trim()) {
        res.status(400).json({ error: 'Comando vazio.' });
        return;
      }
      const result = await parseStudyCommand({
        command: command.slice(0, 600),
        activeFronts: Array.isArray(activeFronts) ? activeFronts : [],
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/gemini/base-lesson', async (req, res) => {
    try {
      const body = req.body ?? {};
      if (!body.topicId || !body.topicTitle) {
        res.status(400).json({ error: 'Dados do tópico insuficientes.' });
        return;
      }
      const result = await generateBaseBridgeLesson(body);
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/gemini/handbook', async (req, res) => {
    try {
      const body = req.body ?? {};
      if (!body.topicId || !body.topicTitle) {
        res.status(400).json({ error: 'Dados do tópico insuficientes para apostila.' });
        return;
      }
      const result = await generateHandbookMethod06({
        ...body,
        missingSources: Array.isArray(body.missingSources) ? body.missingSources : [],
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/gemini/essay-grade', async (req, res) => {
    try {
      const { promptTitle, userTitle, bodyText, lineCount } = req.body ?? {};
      if (!bodyText || typeof bodyText !== 'string' || bodyText.trim().length < 20) {
        res.status(400).json({ error: 'Envie o texto da redação para avaliação.' });
        return;
      }
      const result = await gradeEssay({
        promptTitle: String(promptTitle ?? 'Tema dissertativo'),
        userTitle: String(userTitle ?? 'Sem título'),
        bodyText,
        lineCount: Number(lineCount) || 20,
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/gemini/explain', async (req, res) => {
    try {
      const body = req.body ?? {};
      if (!body.question || typeof body.question !== 'string') {
        res.status(400).json({ error: 'Pergunta ou contexto obrigatório.' });
        return;
      }
      const result = await explainDoubt(body);
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/gemini/review-summary', async (req, res) => {
    try {
      const body = req.body ?? {};
      if (!body.topicId || !body.topicTitle) {
        res.status(400).json({ error: 'Dados do tópico insuficientes para síntese de revisão.' });
        return;
      }
      const result = await generateCondensedReview({
        topicId: String(body.topicId),
        topicTitle: String(body.topicTitle),
        frontLabel: String(body.frontLabel ?? ''),
        localizacao: String(body.localizacao ?? ''),
        stageLabel: body.stageLabel ? String(body.stageLabel) : undefined,
        errorNotes: Array.isArray(body.errorNotes) ? body.errorNotes.map(String) : [],
        excerptText: body.excerptText ? String(body.excerptText) : undefined,
        pdfSliceBase64: body.pdfSliceBase64 ? String(body.pdfSliceBase64) : null,
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Estudos TRT 4.1 em execução na porta ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Falha ao iniciar servidor:', err);
  process.exit(1);
});
