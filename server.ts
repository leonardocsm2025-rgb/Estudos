import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GeminiConfigError,
  explainDoubt,
  generateBaseBridgeLesson,
  generateCondensedReview,
  generateHandbookMethod06,
  generateWeakSpotQuestions,
  gradeEssay,
  parseStudyCommand,
  streamCondensedReview,
} from './server/geminiService';
import {
  sanitizeBase64Pdf,
  sanitizeHighlights,
  sanitizeString,
  sanitizeStringArray,
  securityHeadersMiddleware,
  verifyAiAccessMiddleware,
} from './server/security';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const port = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      version: '5.0',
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
    const safeStatus = status >= 400 && status < 600 ? status : 500;
    const message =
      safeStatus < 500 && err instanceof Error
        ? err.message
        : 'Não foi possível concluir a solicitação de IA neste momento. Tente novamente em instantes.';
    if (safeStatus >= 500) {
      console.error('[Estudos TRT 5.0 API Error]', err);
    }
    res.status(safeStatus).json({ error: message });
  }

  // Protect all Gemini routes with Firebase ID Token verification (or throttled Demo mode) + rate limit
  app.use('/api/gemini', verifyAiAccessMiddleware);

  app.post('/api/gemini/session-parse', async (req, res) => {
    try {
      const command = sanitizeString(req.body?.command, 600);
      if (!command) {
        res.status(400).json({ error: 'Comando vazio.' });
        return;
      }
      const activeFronts = sanitizeStringArray(req.body?.activeFronts, 10, 64);
      const result = await parseStudyCommand({ command, activeFronts });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/gemini/base-lesson', async (req, res) => {
    try {
      const topicId = sanitizeString(req.body?.topicId, 32);
      const topicTitle = sanitizeString(req.body?.topicTitle, 240);
      if (!topicId || !topicTitle) {
        res.status(400).json({ error: 'Dados do tópico insuficientes.' });
        return;
      }
      const result = await generateBaseBridgeLesson({
        topicId,
        topicTitle,
        missingConcepts: sanitizeStringArray(req.body?.missingConcepts, 12, 200),
        remediationSource: sanitizeString(req.body?.remediationSource, 300),
        remediationInstruction: sanitizeString(req.body?.remediationInstruction, 600),
        verificationPrompt: sanitizeString(req.body?.verificationPrompt, 500),
        excerptText: sanitizeString(req.body?.excerptText, 14000) || undefined,
        pdfSliceBase64: sanitizeBase64Pdf(req.body?.pdfSliceBase64),
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/gemini/handbook', async (req, res) => {
    try {
      const topicId = sanitizeString(req.body?.topicId, 32);
      const topicTitle = sanitizeString(req.body?.topicTitle, 240);
      if (!topicId || !topicTitle) {
        res.status(400).json({ error: 'Dados do tópico insuficientes para apostila.' });
        return;
      }
      const result = await generateHandbookMethod06({
        topicId,
        topicTitle,
        frontLabel: sanitizeString(req.body?.frontLabel, 100),
        sourcesDesc: sanitizeString(req.body?.sourcesDesc, 400),
        excerptText: sanitizeString(req.body?.excerptText, 18000) || undefined,
        pdfSliceBase64: sanitizeBase64Pdf(req.body?.pdfSliceBase64),
        missingSources: sanitizeStringArray(req.body?.missingSources, 15, 200),
        highlights: sanitizeHighlights(req.body?.highlights),
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/gemini/essay-grade', async (req, res) => {
    try {
      const bodyText = sanitizeString(req.body?.bodyText, 12000);
      if (bodyText.length < 20) {
        res.status(400).json({ error: 'Envie o texto da redação para avaliação.' });
        return;
      }
      const result = await gradeEssay({
        promptTitle: sanitizeString(req.body?.promptTitle, 300) || 'Tema dissertativo',
        userTitle: sanitizeString(req.body?.userTitle, 200) || 'Sem título',
        bodyText,
        lineCount: Math.max(1, Math.min(60, Number(req.body?.lineCount) || 20)),
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/gemini/explain', async (req, res) => {
    try {
      const question = sanitizeString(req.body?.question, 2000);
      if (!question) {
        res.status(400).json({ error: 'Pergunta ou contexto obrigatório.' });
        return;
      }
      const result = await explainDoubt({
        topicId: sanitizeString(req.body?.topicId, 32) || 'GERAL',
        topicTitle: sanitizeString(req.body?.topicTitle, 240),
        frontLabel: sanitizeString(req.body?.frontLabel, 100),
        question,
        sourceRef: sanitizeString(req.body?.sourceRef, 300),
        excerptText: sanitizeString(req.body?.excerptText, 14000) || undefined,
        pdfSliceBase64: sanitizeBase64Pdf(req.body?.pdfSliceBase64),
        highlights: sanitizeHighlights(req.body?.highlights),
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/gemini/review-summary', async (req, res) => {
    try {
      const topicId = sanitizeString(req.body?.topicId, 32);
      const topicTitle = sanitizeString(req.body?.topicTitle, 240);
      if (!topicId || !topicTitle) {
        res.status(400).json({ error: 'Dados do tópico insuficientes para síntese de revisão.' });
        return;
      }
      const result = await generateCondensedReview({
        topicId,
        topicTitle,
        frontLabel: sanitizeString(req.body?.frontLabel, 100),
        localizacao: sanitizeString(req.body?.localizacao, 300),
        stageLabel: sanitizeString(req.body?.stageLabel, 80) || undefined,
        errorNotes: sanitizeStringArray(req.body?.errorNotes, 8, 400),
        excerptText: sanitizeString(req.body?.excerptText, 14000) || undefined,
        pdfSliceBase64: sanitizeBase64Pdf(req.body?.pdfSliceBase64),
        highlights: sanitizeHighlights(req.body?.highlights),
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/gemini/review-summary/stream', async (req, res) => {
    const topicId = sanitizeString(req.body?.topicId, 32);
    const topicTitle = sanitizeString(req.body?.topicTitle, 240);
    if (!topicId || !topicTitle) {
      res.status(400).json({ error: 'Dados do tópico insuficientes para síntese de revisão.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    try {
      const fullText = await streamCondensedReview(
        {
          topicId,
          topicTitle,
          frontLabel: sanitizeString(req.body?.frontLabel, 100),
          localizacao: sanitizeString(req.body?.localizacao, 300),
          stageLabel: sanitizeString(req.body?.stageLabel, 80) || undefined,
          errorNotes: sanitizeStringArray(req.body?.errorNotes, 8, 400),
          excerptText: sanitizeString(req.body?.excerptText, 14000) || undefined,
          pdfSliceBase64: sanitizeBase64Pdf(req.body?.pdfSliceBase64),
          highlights: sanitizeHighlights(req.body?.highlights),
        },
        (chunk) => {
          res.write(`data: ${JSON.stringify({ delta: chunk })}\n\n`);
        },
      );
      res.write(`data: ${JSON.stringify({ done: true, summaryMarkdown: fullText })}\n\n`);
      res.end();
    } catch (err) {
      const msg =
        err instanceof GeminiConfigError
          ? err.message
          : 'Erro ao transmitir síntese 80/20. Tente novamente.';
      res.write(`data: ${JSON.stringify({ error: msg })}\n\n`);
      res.end();
    }
  });

  app.post('/api/gemini/weak-spot-questions', async (req, res) => {
    try {
      const topicId = sanitizeString(req.body?.topicId, 32);
      const topicTitle = sanitizeString(req.body?.topicTitle, 240);
      if (!topicId || !topicTitle) {
        res.status(400).json({ error: 'Dados do tópico obrigatórios para gerar questões inéditas.' });
        return;
      }
      const result = await generateWeakSpotQuestions({
        topicId,
        topicTitle,
        frontLabel: sanitizeString(req.body?.frontLabel, 100),
        localizacao: sanitizeString(req.body?.localizacao, 300),
        reason: sanitizeString(req.body?.reason, 300) || undefined,
        count: Math.max(2, Math.min(5, Number(req.body?.count) || 3)),
        errorNotes: sanitizeStringArray(req.body?.errorNotes, 8, 400),
        highlights: sanitizeHighlights(req.body?.highlights),
        excerptText: sanitizeString(req.body?.excerptText, 12000) || undefined,
      });
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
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

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Estudos TRT 5.0 em execução na porta ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Falha ao iniciar servidor:', err);
  process.exit(1);
});
