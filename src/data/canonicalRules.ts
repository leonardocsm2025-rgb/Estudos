import type {
  ExternalVolumeInfo,
  FrontId,
  PrerequisiteRule,
  ReviewStage,
} from '../types/study';

export const TIMEZONE = 'America/Sao_Paulo';
export const EDITAL_CODE = 'TRT3-TJAA-2022-RET';

export const FRONT_METADATA: Record<
  FrontId,
  {
    id: FrontId;
    label: string;
    shortLabel: string;
    editalPointsCount: number;
    consolidatedContribution: number;
    entryMaterialCode: string;
    entrySummary: string;
    entrySourceDetail: string;
    entryVolumeCode: string;
    entryOriginPage: number | null;
    entryPhysicalPage: number | null;
    entryVideoCode: string | null;
  }
> = {
  direito_trabalho: {
    id: 'direito_trabalho',
    label: 'Noções de Direito do Trabalho',
    shortLabel: 'Direito do Trabalho',
    editalPointsCount: 83,
    consolidatedContribution: 83,
    entryMaterialCode: 'G27',
    entrySummary:
      'Papéis de empregador e empregado, diferença entre direito material e processo e introdução a princípios e fontes.',
    entrySourceDetail:
      'G27 (Déborah Paiva, Vol. 19) · pp. 7–8 da parte (pp. físicas 1187–1188) · Alternativa em vídeo: V269 (Gervásio Meireles, 31min52s).',
    entryVolumeCode: '19',
    entryOriginPage: 7,
    entryPhysicalPage: 1187,
    entryVideoCode: 'V269',
  },
  lingua_portuguesa: {
    id: 'lingua_portuguesa',
    label: 'Língua Portuguesa',
    shortLabel: 'Língua Portuguesa',
    editalPointsCount: 23,
    consolidatedContribution: 23,
    entryMaterialCode: 'G14',
    entrySummary:
      'O que é um texto, como localizar informações explícitas e distinguir leitura literal de inferência.',
    entrySourceDetail:
      'G14 (Bruno Pilastre, Vol. 16) · pp. 6–8 da parte (pp. físicas 8–10) · Alternativa em vídeo: V001 (Lucas Lemos, 24min47s).',
    entryVolumeCode: '16',
    entryOriginPage: 6,
    entryPhysicalPage: 8,
    entryVideoCode: 'V001',
  },
  nocoes_informatica: {
    id: 'nocoes_informatica',
    label: 'Noções de Informática',
    shortLabel: 'Informática',
    editalPointsCount: 70,
    consolidatedContribution: 70,
    entryMaterialCode: 'H06',
    entrySummary:
      'Arquivo, pasta, nome, caminho, extensão e operações básicas no Explorador de Arquivos do Windows 10.',
    entrySourceDetail:
      'H06 (Guia do Aprovado, Vol. 19) · p. 27 da parte (p. física 197, aulas 2 e 3 de Windows 10). G21 (Vol. 17) é Windows 11 apenas como apoio comparativo.',
    entryVolumeCode: '19',
    entryOriginPage: 27,
    entryPhysicalPage: 197,
    entryVideoCode: 'V042',
  },
  direito_processual_trabalho: {
    id: 'direito_processual_trabalho',
    label: 'Noções de Direito Processual do Trabalho',
    shortLabel: 'Processo do Trabalho',
    editalPointsCount: 99,
    consolidatedContribution: 99,
    entryMaterialCode: 'G03',
    entrySummary:
      'Caminho do conflito trabalhista e papéis básicos de Vara do Trabalho, TRT e TST pelo organograma inicial.',
    entrySourceDetail:
      'G03 (Gustavo Deitos, Vol. 19) · p. 6 da parte (p. física 658) · Rota de guia: H01 p. 42 (p. física 44).',
    entryVolumeCode: '19',
    entryOriginPage: 6,
    entryPhysicalPage: 658,
    entryVideoCode: 'V373',
  },
  redacao: {
    id: 'redacao',
    label: 'Prova Discursiva – Redação',
    shortLabel: 'Redação',
    editalPointsCount: 11,
    consolidatedContribution: 11,
    entryMaterialCode: 'G30',
    entrySummary:
      'Identificação de comando, assunto, recorte temático e formulação de uma tese inicial.',
    entrySourceDetail:
      'V469 (Letícia Bastos, aula 1, 41min56s) ou G30 (Gustavo Silva, Vol. 16) · p. 19 da parte (p. física 363, "O que é dissertação?").',
    entryVolumeCode: '16',
    entryOriginPage: 19,
    entryPhysicalPage: 363,
    entryVideoCode: 'V469',
  },
  legislacao: {
    id: 'legislacao',
    label: 'Legislação',
    shortLabel: 'Legislação',
    editalPointsCount: 84,
    consolidatedContribution: 49,
    entryMaterialCode: 'G01',
    entrySummary:
      'Conceito de barreira, pessoa com deficiência e finalidade protetiva da Lei Brasileira de Inclusão (Lei 13.146/2015).',
    entrySourceDetail:
      'G01 (Daniel Barbosa, Vol. 18) · pp. 4–6 da parte (pp. físicas 6–8) + texto oficial da Lei nº 13.146/2015.',
    entryVolumeCode: '18',
    entryOriginPage: 4,
    entryPhysicalPage: 6,
    entryVideoCode: 'V251',
  },
  direito_constitucional: {
    id: 'direito_constitucional',
    label: 'Noções de Direito Constitucional',
    shortLabel: 'Direito Constitucional',
    editalPointsCount: 34,
    consolidatedContribution: 34,
    entryMaterialCode: 'V077',
    entrySummary:
      'Noções inaugurais de Estado, Constituição e norma em um caso simples, antes de classificação e eficácia.',
    entrySourceDetail:
      'V077 (Luciano Dutra, aula 1 Conceito e Sentidos de Constituição, 33min18s) · G32 (Vol. 18, p. física 1287) entra na sequência.',
    entryVolumeCode: '18',
    entryOriginPage: 5,
    entryPhysicalPage: 1291,
    entryVideoCode: 'V077',
  },
  direito_administrativo: {
    id: 'direito_administrativo',
    label: 'Noções de Direito Administrativo',
    shortLabel: 'Direito Administrativo',
    editalPointsCount: 83,
    consolidatedContribution: 83,
    entryMaterialCode: 'G06',
    entrySummary:
      'Estado, função administrativa, interesse público e princípios constitucionais expressos.',
    entrySourceDetail:
      'G06 (Princípios da Administração Pública, Vol. 18) · pp. 6–7 da parte (pp. físicas 122–123) · Vídeo: V230 (Rodrigo Cardoso, 35min36s).',
    entryVolumeCode: '18',
    entryOriginPage: 6,
    entryPhysicalPage: 122,
    entryVideoCode: 'V230',
  },
};

export const ALL_FRONT_IDS: FrontId[] = [
  'direito_trabalho',
  'lingua_portuguesa',
  'nocoes_informatica',
  'direito_processual_trabalho',
  'redacao',
  'legislacao',
  'direito_constitucional',
  'direito_administrativo',
];

export const DEFAULT_FIVE_FRONTS: FrontId[] = [
  'direito_trabalho',
  'lingua_portuguesa',
  'nocoes_informatica',
  'direito_processual_trabalho',
  'redacao',
];

// Exact 20-encounter standard rotation (Section 4)
export const STANDARD_TWENTY_ROTATION: FrontId[] = [
  'direito_trabalho', 'lingua_portuguesa', 'nocoes_informatica', 'direito_processual_trabalho', 'redacao',
  'direito_trabalho', 'lingua_portuguesa', 'legislacao', 'direito_processual_trabalho', 'direito_constitucional',
  'direito_trabalho', 'lingua_portuguesa', 'nocoes_informatica', 'direito_processual_trabalho', 'redacao',
  'direito_trabalho', 'lingua_portuguesa', 'legislacao', 'direito_processual_trabalho', 'direito_administrativo',
];

// Exact pedagogical group ordering per front (Section 2)
export const GROUP_SEQUENCE_BY_FRONT: Record<FrontId, string[]> = {
  lingua_portuguesa: ['M001', 'M003', 'M011', 'M005', 'M004', 'M002', 'M008', 'M007', 'M009', 'M006', 'M010'],
  nocoes_informatica: ['M015', 'M020', 'M021', 'M022', 'M016', 'M017', 'M018', 'M019'],
  direito_constitucional: [
    'M024', 'M027', 'M025', 'M026', 'M028', 'M029', 'M030', 'M031',
    'M032', 'M033', 'M034', 'M035', 'M036', 'M037', 'M038', 'M039',
  ],
  direito_administrativo: [
    'M041', 'M042', 'M044', 'M043', 'M045', 'M046', 'M047', 'M048',
    'M049', 'M050', 'M056', 'M051', 'M055', 'M057', 'M052', 'M053', 'M054',
  ],
  legislacao: ['M063', 'M064', 'M062', 'M065', 'M066', 'M059', 'M060', 'M061'],
  direito_trabalho: [
    'M067', 'M068', 'M069', 'M071', 'M072', 'M073', 'M074', 'M070', 'M094',
    'M075', 'M076', 'M080', 'M081', 'M084', 'M082', 'M085', 'M086', 'M083',
    'M087', 'M077', 'M078', 'M079', 'M091', 'M089', 'M090', 'M100', 'M099',
    'M095', 'M088', 'M092', 'M093', 'M096', 'M097', 'M098',
  ],
  direito_processual_trabalho: [
    'M101', 'M102', 'M113', 'M103', 'M104', 'M105', 'M106', 'M108', 'M111',
    'M116', 'M109', 'M110', 'M112', 'M117', 'M114', 'M115', 'M119', 'M120',
    'M118', 'M121', 'M122', 'M107', 'M123', 'M124', 'M125', 'M126', 'M127',
    'M128', 'M129',
  ],
  redacao: ['M130', 'M131', 'M132'],
};

// Mandatory release rules (Section 2 table + G28 p.43 didactic regression)
export const MANDATORY_PREREQUISITE_RULES: PrerequisiteRule[] = [
  {
    id: 'RULE_G28_P43_SUCESSAO',
    targetPattern: 'G28 p.43|M072.02|sucessão de empregadores',
    targetLabel: 'Sucessão de empregadores (G28 p. 43 · p. física 1321 · M072.02)',
    requiredTopicIds: ['M067.01', 'M069.01', 'M069.02', 'M069.03'],
    requiredConcepts: [
      'Relação de trabalho e vínculo de emprego',
      'Sujeitos: empregado e empregador',
      'Princípios da continuidade, intangibilidade contratual e despersonalização do empregador',
    ],
    remediationSource: 'G28 (Vol. 19) · pp. 5–37 da parte (pp. físicas 1283–1315) ou G27 pp. 7–8 (pp. físicas 1187–1188)',
    remediationTitle: 'Construir base em vínculo, empregador e princípios antes da p. 43 de G28',
    remediationInstruction:
      'A p. 43 de G28 (p. física 1321) pressupõe intangibilidade contratual, despersonalização do empregador e vínculo de emprego. Comece pelas pp. 5–37 de G28 (pp. físicas 1283–1315) ou revise G27.',
    verificationPrompt:
      'Explique com suas palavras por que a mudança de propriedade da empresa não rompe automaticamente o contrato de trabalho (despersonalização + continuidade).',
  },
  {
    id: 'RULE_CRASE',
    targetPattern: 'M009.01|crase|G20 p.40',
    targetLabel: 'Emprego de crase (M009.01)',
    requiredTopicIds: ['M007.01', 'M007.02'],
    requiredConcepts: [
      'Regência nominal e verbal (termo regente que exige preposição "a")',
      'Artigo definido feminino "a(s)" e reconhecimento do termo regido',
    ],
    remediationSource: 'G20 p. 33 / S06 pp. 62–63 (Regência) + G42 pp. 22–24 (Artigo)',
    remediationTitle: 'Dominar regência e encontro preposição + artigo antes de Crase',
    remediationInstruction:
      'Antes de decorar exceções de crase, confirme que o termo anterior exige a preposição "a" e o termo seguinte aceita o artigo feminino "a(s)".',
    verificationPrompt:
      'Na frase "O servidor referiu-se à norma do TRT", identifique qual palavra exige a preposição e qual aceita o artigo.',
  },
  {
    id: 'RULE_VIRGULA_ORACOES',
    targetPattern: 'M010.01|pontuação|vírgula',
    targetLabel: 'Vírgula entre orações e pontuação (M010.01)',
    requiredTopicIds: ['M002.03', 'M004.01'],
    requiredConcepts: [
      'Reconhecimento de verbo, oração e limite entre orações',
      'Noção de período simples, coordenação e subordinação',
    ],
    remediationSource: 'G44 pp. 6–15 (Período Simples) + G46 pp. 5–21 (Coordenação e Subordinação)',
    remediationTitle: 'Delimitar verbos e orações antes das regras de pontuação',
    remediationInstruction:
      'A vírgula entre orações depende de localizar cada verbo e distinguir oração coordenada, subordinada adverbial, adjetiva ou substantiva.',
    verificationPrompt:
      'Quantas orações existem em "Quando o prazo termina, a secretaria certifica o ato" e qual delas é subordinada?',
  },
  {
    id: 'RULE_CALC_FUNCOES',
    targetPattern: 'M017.06|funções.*calc|planilha.*funç',
    targetLabel: 'Funções no LibreOffice Calc (M017.06)',
    requiredTopicIds: ['M017.02', 'M017.05'],
    requiredConcepts: [
      'Células, linhas, colunas e intervalos',
      'Fórmulas básicas e referências relativas/absolutas',
    ],
    remediationSource: 'G10 pp. 45–60 (Fórmulas e Referências como apoio conceitual) + Guia LibreOffice Calc 7.1 (F-LO)',
    remediationTitle: 'Praticar células, intervalos e referências antes de funções compostas',
    remediationInstruction:
      'Antes de funções do Calc 7.1.6+, aponte um intervalo (ex.: A1:A5) e monte uma fórmula simples com soma e referência fixa ($).',
    verificationPrompt:
      'Qual a diferença entre =SOMA(A1:A3) e =A1+$B$1 ao copiar a fórmula para a linha de baixo?',
  },
  {
    id: 'RULE_WORKSPACE_SHARE',
    targetPattern: 'M019|compartilhamento.*workspace',
    targetLabel: 'Compartilhamento avançado em Google Workspace (M019)',
    requiredTopicIds: ['M019.04'],
    requiredConcepts: [
      'Acesso à conta Google, abertura e localização de arquivo no Drive',
      'Papéis de permissão (leitor, comentador, editor)',
    ],
    remediationSource: 'F-WS (Guias Google Workspace) + H07 p. 30',
    remediationTitle: 'Confirmar base de acesso e permissões no Google Drive',
    remediationInstruction:
      'Identifique primeiro onde localizar o arquivo no Drive e o impacto de cada nível de permissão antes de cenários avançados de compartilhamento.',
    verificationPrompt:
      'Qual a diferença prática entre compartilhar um arquivo do Drive como "Comentador" e como "Editor"?',
  },
  {
    id: 'RULE_COMPETENCIA_JT',
    targetPattern: 'M102|M113|competência.*justiça',
    targetLabel: 'Competência específica e conflito de competência na JT (M102 / M113)',
    requiredTopicIds: ['M101.01', 'M101.02'],
    requiredConcepts: [
      'Estrutura orgânica da Justiça do Trabalho (Vara, TRT, TST)',
      'Diferença entre órgão jurisdicional e competência em razão da matéria, função e território',
    ],
    remediationSource: 'G03 p. 6 (Vol. 19 p. física 658) + G37 (Organograma)',
    remediationTitle: 'Dominar os órgãos da Justiça do Trabalho antes de competência',
    remediationInstruction:
      'Fixe primeiro quais são os órgãos da Justiça do Trabalho e quem julga originariamente antes de entrar em competência territorial ou conflito.',
    verificationPrompt:
      'Em regra, qual órgão da Justiça do Trabalho julga inicialmente a reclamação trabalhista individual?',
  },
  {
    id: 'RULE_PAD_8112',
    targetPattern: 'M051|processo administrativo disciplinar|PAD',
    targetLabel: 'Processo Administrativo Disciplinar – PAD (M051)',
    requiredTopicIds: ['M044.01', 'M047.01', 'M050.01', 'M050.04'],
    requiredConcepts: [
      'Cargo e vínculo estatutário (Lei 8.112/1990)',
      'Deveres, proibições e responsabilidades do servidor',
      'Diferença entre processo administrativo geral (Lei 9.784), sindicância e PAD',
    ],
    remediationSource: 'G24 pp. 6–55 (Vol. 18 pp. físicas 780–829)',
    remediationTitle: 'Construir base em cargo, deveres e responsabilidades antes do PAD',
    remediationInstruction:
      'Antes das fases do PAD e rito sumário, consolide deveres, proibições, penalidades e a diferença entre sindicância investigativa/punitiva e PAD.',
    verificationPrompt:
      'Quando a Lei 8.112/1990 permite aplicar penalidade via sindicância sem instaurar PAD completo?',
  },
  {
    id: 'RULE_PRESCRICAO_INTERCORRENTE',
    targetPattern: 'M107.03|prescrição intercorrente',
    targetLabel: 'Prescrição intercorrente no processo do trabalho (M107.03)',
    requiredTopicIds: ['M107.01', 'M121.01'],
    requiredConcepts: [
      'Distinção entre prescrição bienal/quinquenal material e prescrição na execução',
      'Noção de fase de execução e intimação para cumprimento',
    ],
    remediationSource: 'H10 p. 27 (Execução) + CLT art. 11-A',
    remediationTitle: 'Distinguir prescrição da pretensão e fase executória antes da intercorrente',
    remediationInstruction:
      'Entenda primeiro a diferença entre a prescrição que corre antes/depois da extinção do contrato e a inércia durante a execução trabalhista.',
    verificationPrompt:
      'A partir de que momento começa a fluir o prazo de dois anos da prescrição intercorrente na CLT (art. 11-A)?',
  },
  {
    id: 'RULE_EXECUCAO_RECURSOS',
    targetPattern: 'M121|M122|M123|M124|M125|M126.05|execução|liquidação|penhora|agravo de petição',
    targetLabel: 'Liquidação, execução, penhora e recursos da execução (M121–M126.05)',
    requiredTopicIds: ['M119.01', 'M126.01'],
    requiredConcepts: [
      'Sentença condenatória, título executivo e coisa julgada',
      'Diferença entre fase de conhecimento/condenação e fase de liquidação/execução',
      'Fundamentos gerais dos recursos trabalhistas',
    ],
    remediationSource: 'H10 / H07–H09 (Vol. 19) + G03 / trilha de Sentença e Coisa Julgada (M119)',
    remediationTitle: 'Consolidar sentença, título executivo e base recursal antes de Execução',
    remediationInstruction:
      'Execução e agravo de petição exigem domínio prévio de sentença, coisa julgada, título executivo e teoria geral dos recursos.',
    verificationPrompt:
      'Qual a diferença entre o objetivo da fase de liquidação (M121) e o da fase de execução forçada (M122–M123)?',
  },
  {
    id: 'RULE_REDACAO_COMPLETA',
    targetPattern: 'M132.02|redação completa',
    targetLabel: 'Redação completa no formato histórico 20–30 linhas (M132.02)',
    requiredTopicIds: ['M130.01', 'M130.02', 'M130.04', 'M131.01'],
    requiredConcepts: [
      'Formulação de tese e projeto de texto (M130)',
      'Desenvolvimento argumentativo e ao menos uma revisão guiada de coesão (M131)',
    ],
    remediationSource: 'G30 pp. 19–39 (Vol. 16 pp. físicas 363–383) + V469–V471',
    remediationTitle: 'Treinar tese, argumento e revisão guiada antes da redação completa cronometrada',
    remediationInstruction:
      'Antes de redigir 20–30 linhas sob tempo, pratique montar o tema, uma tese clara e ao menos um parágrafo argumentativo revisado.',
    verificationPrompt:
      'Escreva em duas linhas a tese central e um argumento de apoio para um tema sobre acessibilidade no serviço público.',
  },
];

export const EXTERNAL_VOLUMES: ExternalVolumeInfo[] = [
  { volumeCode: '06', fileName: '06_REVISOES_E_APOSTILAS_SOB_PEDIDO.pdf', physicalPages: 45, exceedsGeminiPages: false, exceedsGeminiSize: false, role: 'Método completo de revisões e apostilas sob pedido' },
  { volumeCode: '08', fileName: '08_EDITAL_TRT_MG_2022_E_RETIFICACOES.pdf', physicalPages: 78, exceedsGeminiPages: false, exceedsGeminiSize: false, role: 'Edital 01/2022, Anexo II (pp. 39–42), redação (p. 21) e retificação Informática (p. 66)' },
  { volumeCode: '09', fileName: '09_PROVAS_E_GABARITOS_TRT_MG_E_TRT_4.pdf', physicalPages: 58, exceedsGeminiPages: false, exceedsGeminiSize: false, role: 'Caderno 101 FUMARC (pp. 3–39), Redação (pp. 32–33) e T15 FCC TRT4 (pp. 41–58)' },
  { volumeCode: '10', fileName: '10_BANCO_LINGUA_PORTUGUESA_FUMARC.pdf', physicalPages: 1044, exceedsGeminiPages: true, exceedsGeminiSize: false, role: 'Banco de Questões de Língua Portuguesa FUMARC (leitura por intervalo de página)' },
  { volumeCode: '11', fileName: '11_BANCO_NOCOES_DE_INFORMATICA_FUMARC.pdf', physicalPages: 111, exceedsGeminiPages: false, exceedsGeminiSize: false, role: 'Banco de Questões de Noções de Informática FUMARC' },
  { volumeCode: '12', fileName: '12_BANCOS_NOCOES_DE_DIREITO_CONSTITUCIONAL_E_ADMINISTRATIVO_FCC.pdf', physicalPages: 651, exceedsGeminiPages: false, exceedsGeminiSize: false, role: 'Bancos de Direito Constitucional e Administrativo FCC' },
  { volumeCode: '13', fileName: '13_BANCO_DIREITO_DO_TRABALHO_E_DIREITO_PROCESSUAL_DO_TRABALHO_FCC.pdf', physicalPages: 398, exceedsGeminiPages: false, exceedsGeminiSize: false, role: 'Bancos de Direito do Trabalho e Processo do Trabalho FCC' },
  { volumeCode: '14', fileName: '14_LEGISLACAO_LGPD_REGIMENTO_INTERNO_E_CODIGO_DE_ETICA.pdf', physicalPages: 248, exceedsGeminiPages: false, exceedsGeminiSize: false, role: 'LGPD, Regimento Interno TRT3 e Código de Ética (Res. GP 434/2026)' },
  { volumeCode: '15', fileName: '15_BANCOS_COMPLEMENTARES_ADMINISTRACAO_PUBLICA_E_DIREITOS_HUMANOS.pdf', physicalPages: 226, exceedsGeminiPages: false, exceedsGeminiSize: false, role: 'Reserva complementar (Administração Pública e Direitos Humanos)' },
  { volumeCode: '16', fileName: '16_PDFS_LINGUA_PORTUGUESA_E_REDACAO.pdf', physicalPages: 1472, exceedsGeminiPages: true, exceedsGeminiSize: false, role: 'Apostilas G14, G18, G20, G30, G41–G47 e apoios S01–S25' },
  { volumeCode: '17', fileName: '17_PDFS_NOCOES_DE_INFORMATICA.pdf', physicalPages: 1025, exceedsGeminiPages: true, exceedsGeminiSize: true, role: 'Apostilas G08–G11 e G21 (Windows 11 comparativo; ~57 MB)' },
  { volumeCode: '18', fileName: '18_PDFS_CONSTITUCIONAL_ADMINISTRATIVO_E_LEGISLACAO.pdf', physicalPages: 2550, exceedsGeminiPages: true, exceedsGeminiSize: false, role: 'Apostilas G01–G06, G13–G40 e G48 (LBI, Adm, Const, LGPD)' },
  { volumeCode: '19', fileName: '19_PDFS_TRABALHISTAS_E_GUIAS_DE_ESTUDO.pdf', physicalPages: 1694, exceedsGeminiPages: true, exceedsGeminiSize: false, role: 'Apostilas trabalhistas (G03, G27, G28...) e Guias H01–H12' },
];

export const REVIEW_STAGE_DAYS: Record<ReviewStage, number> = {
  mesma_noite: 0,
  d2: 2,
  d7: 7,
  d21: 21,
  d45: 45,
  d90: 90,
};

export const REVIEW_STAGE_LABELS: Record<ReviewStage, string> = {
  mesma_noite: 'Mesma noite',
  d2: 'D+2',
  d7: 'D+7',
  d21: 'D+21',
  d45: 'D+45',
  d90: 'D+90',
};

export const HISTORICAL_PRESERVED_RECORDS = [
  {
    id: 'HIST-001',
    label: 'Controle anterior — Língua Portuguesa (28/30 + 2 erros revisados)',
    detail:
      'Registro histórico descritivo sem data, IDs ou vínculo verificável por subconteúdo. Mantido apenas como referência e excluído de desbloqueios, domínio e revisões.',
    excludedFromMastery: true,
  },
  {
    id: 'Q3965820',
    label: 'Questão mencionada anteriormente (Vol. 13 pp. físicas 252–253)',
    detail:
      'Exposição efetiva indeterminada no reinício do zero (M072.02 / M073.01). Reservada para prática posterior após conclusão dos pré-requisitos.',
    excludedFromMastery: true,
  },
];
