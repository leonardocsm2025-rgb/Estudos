import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'public/assets/aistudio');
const OUT_DIR = path.join(ROOT, 'src/data/generated');

fs.mkdirSync(OUT_DIR, { recursive: true });

function readMd(prefix) {
  const files = fs.readdirSync(ASSETS_DIR).filter((f) => f.startsWith(prefix) && f.endsWith('.md'));
  if (files.length === 0) throw new Error(`Arquivo fonte não encontrado para prefixo: ${prefix}`);
  return {
    fileName: files[0],
    content: fs.readFileSync(path.join(ASSETS_DIR, files[0]), 'utf8'),
  };
}

const f02 = readMd('02_');
const f03 = readMd('03_');
const f04 = readMd('04_');
const fSpec = readMd('ESTUDOS_TRT_4_0');

const FRONT_MAP = {
  'Língua Portuguesa (Nível Médio/Superior)': 'lingua_portuguesa',
  'Noções de Informática (Nível Médio/Superior)': 'nocoes_informatica',
  'Noções de Direito Constitucional': 'direito_constitucional',
  'Noções de Direito Administrativo': 'direito_administrativo',
  'Legislação': 'legislacao',
  'Noções de Direito do Trabalho': 'direito_trabalho',
  'Noções de Direito Processual do Trabalho': 'direito_processual_trabalho',
  'Prova Discursiva – Redação': 'redacao',
};

const FRONT_LABELS = {
  lingua_portuguesa: 'Língua Portuguesa',
  nocoes_informatica: 'Noções de Informática',
  direito_constitucional: 'Noções de Direito Constitucional',
  direito_administrativo: 'Noções de Direito Administrativo',
  legislacao: 'Legislação',
  direito_trabalho: 'Noções de Direito do Trabalho',
  direito_processual_trabalho: 'Noções de Direito Processual do Trabalho',
  redacao: 'Prova Discursiva – Redação',
};

// --- 1. PARSE 02_EDITAL_VERTICALIZADO_E_LACUNAS ---
function parse02(content) {
  const lines = content.split(/\r?\n/);
  const normativeAlerts = [];
  const gapReferences = [];
  const prioritySearches = [];
  const groups = [];
  const groupViewLinks = [];
  const frontViews = [];
  const topicById = {};
  const auxiliaryCodes = [];

  let section = '';
  let currentFrontKey = '';
  let currentGroup = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('## ')) {
      section = line.replace(/^## /, '').trim();
      continue;
    }

    if (section.startsWith('Pontos com atualização normativa') && line.startsWith('| M')) {
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.length >= 2) {
        normativeAlerts.push({ pontos: cells[0], descricao: cells[1] });
      }
      continue;
    }

    if (section.startsWith('Referências para cobrir lacunas') && line.startsWith('| F-')) {
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.length >= 2) {
        gapReferences.push({ id: cells[0], referencia: cells[1] });
      }
      continue;
    }

    if (section.startsWith('Buscas prioritárias') && line.startsWith('| M')) {
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.length >= 3) {
        prioritySearches.push({ grupo: cells[0], subconjunto: cells[1], orientacao: cells[2] });
      }
      continue;
    }

    if (section === 'Lista de disciplinas e subconteúdos') {
      if (line.startsWith('### ')) {
        const heading = line.replace(/^### /, '').trim();
        currentFrontKey = FRONT_MAP[heading] || '';
        currentGroup = null;
        continue;
      }

      if (line.startsWith('#### ')) {
        const m = line.match(/^#### (M\d+)\s+—\s+(.+)$/);
        if (m) {
          const code = m[1];
          const title = m[2].trim();
          const isSharedContainer = currentFrontKey === 'legislacao' && ['M059', 'M060', 'M061'].includes(code);
          currentGroup = {
            code,
            title,
            frontId: currentFrontKey,
            frontLabel: FRONT_LABELS[currentFrontKey] || currentFrontKey,
            isSharedContainer,
            cobertura: '',
            pdfApoio: '',
            catalogoVideo: '',
            guias: '',
            rotaEstudo: '',
            complemento: '',
            questoesResumo: '',
            topicIds: [],
          };
          if (isSharedContainer) {
            groupViewLinks.push(currentGroup);
          } else {
            groups.push(currentGroup);
          }
        }
        continue;
      }

      if (currentGroup && line.startsWith('**')) {
        const fieldMatch = line.match(/^\*\*([^*]+)\*\*\s*·\s*(.+)$/);
        if (fieldMatch) {
          const label = fieldMatch[1].trim();
          const val = fieldMatch[2].trim();
          if (label === 'Cobertura') currentGroup.cobertura = val;
          else if (label === 'PDF e apoio') currentGroup.pdfApoio = val;
          else if (label === 'Catálogo de vídeo') currentGroup.catalogoVideo = val;
          else if (label === 'Guias') currentGroup.guias = val;
          else if (label === 'Rota de estudo') currentGroup.rotaEstudo = val;
          else if (label === 'Complemento ou confirmação') currentGroup.complemento = val;
          else if (label === 'Questões') currentGroup.questoesResumo = val;
        }
        continue;
      }

      if (currentGroup && line.startsWith('| M')) {
        const cells = line.split('|').slice(1, -1).map((c) => c.trim());
        const topicId = cells[0];
        if (/^M\d+\.\d+$/.test(topicId)) {
          const originGroup = topicId.split('.')[0];
          const isSharedLink = Boolean(topicById[topicId]);
          const row = {
            id: topicId,
            groupCode: currentGroup.code,
            canonicalGroupCode: originGroup,
            frontId: currentFrontKey,
            frontLabel: FRONT_LABELS[currentFrontKey] || currentFrontKey,
            title: cells[1] || '',
            localizacao: cells[2] || '',
            pratica: cells[3] || '',
            isSharedLink,
          };
          frontViews.push(row);
          currentGroup.topicIds.push(topicId);

          if (!topicById[topicId]) {
            topicById[topicId] = {
              id: topicId,
              groupCode: originGroup,
              primaryFrontId: currentFrontKey,
              visibleFrontIds: [currentFrontKey],
              title: cells[1] || '',
              localizacao: cells[2] || '',
              pratica: cells[3] || '',
              sharedWithFrontId: null,
              sharedGroupCode: null,
              needsPracticeCount: !/produção|ver 05/i.test(cells[3] || '') ? 3 : 1,
            };
          } else {
            topicById[topicId].visibleFrontIds.push(currentFrontKey);
            topicById[topicId].sharedWithFrontId = currentFrontKey;
            topicById[topicId].sharedGroupCode = currentGroup.code;
          }
        }
        continue;
      }
    }

    if (section.startsWith('Apoios e conteúdos adicionais') && line.startsWith('| M')) {
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.length >= 4) {
        auxiliaryCodes.push({
          id: cells[0],
          assunto: cells[1],
          acervo: cells[2],
          uso: cells[3],
        });
      }
    }
  }

  return {
    normativeAlerts,
    gapReferences,
    prioritySearches,
    groups,
    groupViewLinks,
    frontViews,
    topics: Object.values(topicById),
    auxiliaryCodes,
  };
}

// --- 2. PARSE 03_CATALOGO_DE_MATERIAIS_E_LOCALIZADORES ---
function parse03(content) {
  const lines = content.split(/\r?\n/);
  const materials = [];
  const weeklyGuides = [];
  const videos = [];

  let currentVolume = '';
  let currentMaterial = null;
  let currentGuide = null;
  let currentVideoTrack = '';
  let inGuides = false;
  let inVideos = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (line === '## Guias semanais, cursos e aulas indicadas') {
      inGuides = true;
      inVideos = false;
      currentMaterial = null;
      continue;
    }
    if (line === '## Catálogo de videoaulas por disciplina e professor') {
      inGuides = false;
      inVideos = true;
      currentGuide = null;
      continue;
    }
    if (line === '## Mapas da Lulu, degravações e novos PDFs') {
      inGuides = false;
      inVideos = false;
      continue;
    }

    if (!inGuides && !inVideos) {
      const volMatch = line.match(/^### Arquivo (\d+)\s+—\s+(.+)$/);
      if (volMatch) {
        currentVolume = volMatch[1];
        continue;
      }

      const matMatch = line.match(/^\*\*([GSH]\d+)\s+—\s+([^*]+)\*\*\s*·\s*(.+)$/);
      if (matMatch) {
        const code = matMatch[1];
        const title = matMatch[2].trim();
        const meta = matMatch[3];
        const origRange = meta.match(/Origem pp\.\s*(\d+)[–-](\d+)/);
        const volRange = meta.match(/neste volume pp\.\s*(\d+)[–-](\d+)/);
        currentMaterial = {
          code,
          type: code.startsWith('G') ? 'gran_pdf' : code.startsWith('S') ? 'apoio_sintetico' : 'guia_aprovado',
          title,
          volumeNumber: currentVolume,
          originStartPage: origRange ? Number(origRange[1]) : 1,
          originEndPage: origRange ? Number(origRange[2]) : 1,
          volumeStartPage: volRange ? Number(volRange[1]) : 1,
          volumeEndPage: volRange ? Number(volRange[2]) : 1,
          originalFileName: '',
          groups: [],
          practiceStartOriginPage: null,
          practiceStartVolumePage: null,
          answersStartVolumePage: null,
          summary: '',
          granUrl: '',
        };
        materials.push(currentMaterial);
        continue;
      }

      if (currentMaterial) {
        const origFileMatch = line.match(/Arquivo original `([^`]+)`\.(?:\s*Grupos\s+([^.]+)\.)?/);
        if (origFileMatch) {
          currentMaterial.originalFileName = origFileMatch[1];
          if (origFileMatch[2]) {
            currentMaterial.groups = origFileMatch[2].trim().split(/\s+/);
          }
          continue;
        }
        const pratMatch = line.match(/Prática indicada na origem a partir de p\.\s*(\d+)\s*·\s*neste volume p\.\s*(\d+)\s*·\s*respostas a partir de p\.\s*(\d+)/);
        if (pratMatch) {
          currentMaterial.practiceStartOriginPage = Number(pratMatch[1]);
          currentMaterial.practiceStartVolumePage = Number(pratMatch[2]);
          currentMaterial.answersStartVolumePage = Number(pratMatch[3]);
          continue;
        }
        if (line.startsWith('Páginas na origem pelo sumário ·')) {
          currentMaterial.summary = line.replace('Páginas na origem pelo sumário ·', '').trim();
          continue;
        }
        const urlMatch = line.match(/\[Abrir PDF na plataforma do Gran\]\(([^)]+)\)/);
        if (urlMatch) {
          currentMaterial.granUrl = urlMatch[1];
          continue;
        }
      }
    }

    if (inGuides) {
      const hMatch = line.match(/^### (H\d+)\s+—\s+(.+)$/);
      if (hMatch) {
        currentGuide = { code: hMatch[1], title: hMatch[2], entries: [] };
        weeklyGuides.push(currentGuide);
        continue;
      }
      if (currentGuide && line.startsWith('| ') && !line.startsWith('| Página') && !line.startsWith('| ---')) {
        const cells = line.split('|').slice(1, -1).map((c) => c.trim());
        if (cells.length >= 5) {
          currentGuide.entries.push({
            volumePage: Number(cells[0]) || 0,
            subject: cells[1],
            lessonNumbers: cells[2],
            groups: cells[3].split(/\s+/).filter(Boolean),
            application: cells[4],
          });
        }
      }
    }

    if (inVideos) {
      if (line.startsWith('### ')) {
        currentVideoTrack = line.replace(/^### /, '').trim();
        continue;
      }
      if (line.startsWith('| V')) {
        const cells = line.split('|').slice(1, -1).map((c) => c.trim());
        if (cells.length >= 7) {
          const [frontLabel, professor] = currentVideoTrack.split('·').map((s) => s.trim());
          videos.push({
            code: cells[0],
            lessonNumber: cells[1],
            title: cells[2],
            duration: cells[3],
            trackTopic: cells[4],
            groups: cells[5].split(/\s+/).filter(Boolean),
            url: cells[6] === '—' ? '' : cells[6],
            frontLabel: frontLabel || '',
            professor: professor || '',
          });
        }
      }
    }
  }

  return { materials, weeklyGuides, videos };
}

// --- 3. PARSE 04_INCIDENCIA_E_INDICE_DE_QUESTOES ---
function parse04(content) {
  const lines = content.split(/\r?\n/);
  const caderno101 = [];
  const lbiItems = [];
  const specificLocators = [];
  const incidenceSeries = [];
  const questionRecords = [];

  let section = '';
  let subSection = '';
  let currentIncidence = null;
  let currentBankMeta = { label: '', bankCode: '', volumeFile: '' };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('## ')) {
      section = line.replace(/^## /, '').trim();
      subSection = '';
      continue;
    }
    if (line.startsWith('### ')) {
      subSection = line.replace(/^### /, '').trim();
      if (section.startsWith('Incidência e condições')) {
        currentIncidence = { title: subSection, denominatorNote: '', rows: [] };
        incidenceSeries.push(currentIncidence);
      } else if (section.startsWith('Índice por banco')) {
        const parts = subSection.split('·').map((s) => s.trim());
        currentBankMeta = { label: parts[0] || subSection, bankCode: parts[1] || '', volumeFile: '' };
      }
      continue;
    }

    if (section.startsWith('Estrutura da prova') && line.startsWith('| TRT3-2022-101-')) {
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.length >= 5) {
        const number = Number(cells[0].split('-').pop());
        caderno101.push({
          id: cells[0],
          itemNumber: number,
          volume09Page: Number(cells[1]),
          topicId: cells[2],
          granEquivalentId: cells[3] === '—' ? null : cells[3],
          status: cells[4],
          isAnnulled: cells[4].toLowerCase() === 'anulada',
        });
      }
      continue;
    }

    if (section.startsWith('Estoque por recorte')) {
      if (subSection === 'Lei Brasileira de Inclusão da Pessoa com Deficiência' && line.startsWith('| G')) {
        const cells = line.split('|').slice(1, -1).map((c) => c.trim());
        if (cells.length >= 6) {
          lbiItems.push({
            id: cells[0],
            pdfCode: cells[1],
            originPage: Number(cells[2]),
            volume18Page: Number(cells[3]),
            banca: cells[4],
            year: Number(cells[5]),
          });
        }
      } else if (subSection === 'Localizadores de prática específica' && line.startsWith('| M')) {
        const cells = line.split('|').slice(1, -1).map((c) => c.trim());
        if (cells.length >= 3) {
          specificLocators.push({
            topicId: cells[0],
            count: Number(cells[1]) || 0,
            examples: cells[2],
          });
        }
      }
      continue;
    }

    if (section.startsWith('Incidência e condições') && currentIncidence) {
      if (line.startsWith('**Denominador:')) {
        currentIncidence.denominatorNote = line.replace(/\*\*/g, '');
      } else if (line.startsWith('| ') && !line.startsWith('| Tema') && !line.startsWith('|---') && !line.startsWith('| ---')) {
        const cells = line.split('|').slice(1, -1).map((c) => c.trim());
        if (cells.length >= 4) {
          currentIncidence.rows.push({
            tema: cells[0],
            estoque: Number(cells[1]) || 0,
            frequenciaBruta: cells[2],
            indiceRecencia: cells[3],
          });
        }
      }
      continue;
    }

    if (section.startsWith('Índice por banco')) {
      const arqMatch = line.match(/Arquivo (\d+_[^\s.]+\.pdf)/);
      if (arqMatch) {
        currentBankMeta.volumeFile = arqMatch[1];
        continue;
      }
      if (line.startsWith('#### ')) {
        currentBankMeta.family = line.replace(/^#### /, '').trim();
        continue;
      }
      if (line.startsWith('| Q')) {
        const cells = line.split('|').slice(1, -1).map((c) => c.trim());
        if (cells.length >= 5) {
          questionRecords.push({
            id: cells[0],
            pages: cells[1],
            year: Number(cells[2]) || 0,
            originScope: cells[3],
            groups: cells[4].split(/\s+/).filter(Boolean),
            bankCode: currentBankMeta.bankCode,
            bankLabel: currentBankMeta.label,
            family: currentBankMeta.family || '',
            volumeFile: currentBankMeta.volumeFile,
          });
        }
      }
    }
  }

  const uniqueQuestionIds = new Set(questionRecords.map((q) => q.id)).size;

  return {
    caderno101,
    lbiItems,
    specificLocators,
    incidenceSeries,
    questionRecords,
    uniqueQuestionCount: uniqueQuestionIds,
    totalQuestionRecords: questionRecords.length,
  };
}

const s02 = parse02(f02.content);
const c03 = parse03(f03.content);
const q04 = parse04(f04.content);

// Validate exact canonical invariants
const countsByFront = {};
for (const row of s02.frontViews) {
  countsByFront[row.frontId] = (countsByFront[row.frontId] || 0) + 1;
}

const checks = {
  canonicalGroups: s02.groups.length === 123,
  uniqueTopicIds: s02.topics.length === 452,
  frontViewRows: s02.frontViews.length === 487,
  sharedLinks: s02.frontViews.filter((r) => r.isSharedLink).length === 35,
  videos: c03.videos.length === 473,
  materials: c03.materials.length === 90,
  caderno101: q04.caderno101.length === 60,
  lbiItems: q04.lbiItems.length === 57,
  uniqueQuestionIds: q04.uniqueQuestionCount === 2615,
  totalQuestionRecords: q04.totalQuestionRecords === 2635,
};

const failedChecks = Object.entries(checks).filter(([, ok]) => !ok);
if (failedChecks.length > 0) {
  console.error('FALHA NA VALIDAÇÃO CANÔNICA:', failedChecks, {
    groups: s02.groups.length,
    topics: s02.topics.length,
    rows: s02.frontViews.length,
    videos: c03.videos.length,
    materials: c03.materials.length,
    c101: q04.caderno101.length,
    uniqueQs: q04.uniqueQuestionCount,
  });
  process.exit(1);
}

const ingestionReport = {
  edition: 'TRT3-TJAA-2022-RET',
  generatedAt: new Date().toISOString(),
  sources: [
    { code: 'SPEC', fileName: fSpec.fileName, role: 'Especificação ativa (substitui 00, 01, 05, 07)', status: 'carregado' },
    { code: '02', fileName: f02.fileName, role: 'Edital verticalizado, lacunas e 452 pontos', status: 'carregado' },
    { code: '03', fileName: f03.fileName, role: 'Catálogo de materiais, guias e 473 videoaulas', status: 'carregado' },
    { code: '04', fileName: f04.fileName, role: 'Incidência, Caderno 101 e 2.615 questões', status: 'carregado' },
  ],
  totals: {
    canonicalGroups: s02.groups.length,
    sharedGroupViews: s02.groupViewLinks.length,
    uniqueTopicIds: s02.topics.length,
    frontViewRows: s02.frontViews.length,
    sharedLinks: 35,
    auxiliaryCodes: s02.auxiliaryCodes.length,
    materials: c03.materials.length,
    weeklyGuides: c03.weeklyGuides.length,
    videos: c03.videos.length,
    caderno101: q04.caderno101.length,
    lbiItems: q04.lbiItems.length,
    uniqueQuestionIds: q04.uniqueQuestionCount,
    totalQuestionRecords: q04.totalQuestionRecords,
    countsByFront,
  },
  checks,
};

fs.writeFileSync(path.join(OUT_DIR, 'syllabus.json'), JSON.stringify(s02));
fs.writeFileSync(path.join(OUT_DIR, 'catalog.json'), JSON.stringify(c03));
fs.writeFileSync(path.join(OUT_DIR, 'questions.json'), JSON.stringify(q04));
fs.writeFileSync(path.join(OUT_DIR, 'ingestionReport.json'), JSON.stringify(ingestionReport, null, 2));

console.log('Compilação canônica concluída com sucesso:', ingestionReport.totals);
