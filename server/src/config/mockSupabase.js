import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import { env } from './env.js';
import { deriveDepartmentCode } from '../utils/courseParser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');

const INITIAL_DEPARTMENTS = [
  // Faculty of Management and Commerce
  {
    code: 'COMM',
    name: 'Dept. of Commerce',
    description: 'B. Com (3 yrs.), M.Com (2 yrs.), Ph.D. (Commerce)',
  },
  {
    code: 'MGMT',
    name: 'Dept. of Management',
    description: 'BBA (3 yrs.), BBA-MBA (4 yrs.), MBA (2 yrs.), Ph.D. (Management)',
  },
  // Faculty of Computer Science and System Studies
  {
    code: 'CA',
    name: 'Dept. of Computer Application',
    description: 'BCA (3 yrs.), BCA-MCA (5 yrs.), MCA (2 yrs.), PGDCA (1 yrs.), Ph.D. (CSSS)',
  },
  // Faculty of Legal Studies
  {
    code: 'LAW',
    name: 'Dept. of Law',
    description: 'BA-LLB (5 yrs.), BBA-LLB (5 yrs.), LLB (3 yrs.), LLM (2 yrs.), Ph.D. (Law)',
  },
  // Faculty of Education & Psychology
  {
    code: 'EDU',
    name: 'Dept. of Education',
    description: 'D.El.Ed. (2 yrs.), B.Ed. (2 yrs.), MA (Education) (2 yrs.), Ph.D. (Education)',
  },
  {
    code: 'PSY',
    name: 'Dept. of Psychology',
    description: 'MA (Psychology) (2 yrs.), Ph.D. (Psychology)',
  },
  {
    code: 'PHYSED',
    name: 'Dept. of Physical Education',
    description: 'B.P.Ed. (2 yrs.), BPES (3 yrs.), MPES (2 yrs.), Ph.D. (Physical Education)',
  },
  // Faculty of Engineering and Technology
  {
    code: 'CHEM',
    name: 'Dept. of Chemical Engineering',
    description: 'B.Tech. (Chemical Eng.) (4 yrs.), B.Tech. (Petrochemical) (4 yrs.), M.Tech. (Cement & Ceramics) (2 yrs.), M.Tech. (EVS & Engineering) (2 yrs.), Ph.D. (Chemical)',
  },
  {
    code: 'CIVIL',
    name: 'Dept. of Civil Engineering',
    description: 'Diploma (Civil) (3 yrs.), B.Tech. (Civil) (4 yrs.), M.Tech. (CTM) (2 yrs.), M.Tech. (Environmental Engineering) (2 yrs.), M.Tech. (Structural) (2 yrs.), M.Tech. (Transportation) (2 yrs.), Ph.D. (Civil)',
  },
  {
    code: 'CSE',
    name: 'Dept. of Computer Science and Engineering',
    description: 'Diploma (CSE) (3 yrs.), B.Tech. (CSE) (4 yrs.), M.Tech. (CSE) (2 yrs.), M.Tech. (Data Science) (2 yrs.), Ph.D. (CSE)',
  },
  {
    code: 'ECE',
    name: 'Dept. of Electronics and Communication Engineering',
    description: 'B.Tech. (ECE) (4 yrs.), M.Tech. (Dig. Comm.) (2 yrs.), M.Tech. (VLSI) (2 yrs.), Ph.D. (ECE)',
  },
  {
    code: 'EE',
    name: 'Dept. of Electrical Engineering',
    description: 'Diploma (EE) (3 yrs.), B.Tech. (EE) (4 yrs.), B.Tech. (EEE) (4 yrs.), M.Tech. (PED) (2 yrs.), M.Tech. (Power System) (2 yrs.), M.Tech. (Renewable Energy) (2 yrs.), Ph.D. (EE)',
  },
  {
    code: 'MECH',
    name: 'Dept. of Mechanical Engineering',
    description: 'Diploma (Mechanical) (3 yrs.), B.Tech. (Mechanical) (4 yrs.), M.Tech. (Manufacturing) (2 yrs.), M.Tech. (Production Engineering) (2 yrs.), M.Tech. (Thermal) (2 yrs.), Ph.D. (Mechanical)',
  },
  {
    code: 'MINING',
    name: 'Dept. of Mining Engineering',
    description: 'Diploma (Mining) (3 yrs.), B.Tech. (Mining) (4 yrs.)',
  },
  // Faculty of Science & Technology
  {
    code: 'CHEM_SCI',
    name: 'Dept. of Chemistry',
    description: 'B.Sc. (Chemistry) (3 yrs.), M.Sc. (Industrial Chemistry) (2 yrs.), M.Sc. (Organic Chemistry) (2 yrs.), M.Sc. (Analytical Chemistry) (2 yrs.), Ph.D. (Chemistry)',
  },
  {
    code: 'LIFE_SCI',
    name: 'Dept. of Life Science',
    description: 'B.Sc. (BCZ) (3 yrs.), B.Sc. (Bio-Tech) (3 yrs.), B.Sc. (Microbiology) (3 yrs.), M.Sc. (Biochemistry) (2 yrs.), M.Sc. (Bio-Tech) (2 yrs.), M.Sc. (Botany) (2 yrs.), M.Sc. (EVS) (2 yrs.), M.Sc. (Microbiology) (2 yrs.), M.Sc. (Zoology) (2 yrs.), Ph.D. (Biochemistry), Ph.D. (Bio-Tech), Ph.D. (Botany), Ph.D. (EVS), Ph.D. (Microbiology), Ph.D. (Zoology)',
  },
  {
    code: 'MATHS',
    name: 'Dept. of Maths',
    description: 'M.Sc. (Maths) (2 yrs.), Ph.D. (Maths)',
  },
  {
    code: 'PHYSICS',
    name: 'Dept. of Physics',
    description: 'M.Sc. (Physics) (2 yrs.), Ph.D. (Physics)',
  },
  {
    code: 'SCI',
    name: 'General Science & Aviation',
    description: 'B.Sc. (General PCM) (3 yrs.), B.Sc. (Aircraft Maintenance) (4 yrs.)',
  },
  // Faculty of Humanities, Social Science & Fine Arts
  {
    code: 'ECON',
    name: 'Dept. of Economics',
    description: 'MA (Economics) (2 yrs.), Ph.D. (Economics)',
  },
  {
    code: 'GEOG',
    name: 'Dept. of Geography',
    description: 'MA (Geography) (2 yrs.), Ph.D. (Geography)',
  },
  {
    code: 'HIST',
    name: 'Dept. of History',
    description: 'MA (History) (2 yrs.), Ph.D. (History)',
  },
  {
    code: 'HUM',
    name: 'Dept. of Humanities',
    description: 'BA (3 yrs.), BPA (4 yrs.), BVA (4 yrs.), MA (English) (2 yrs.), MA (Hindi) (2 yrs.), MPA (2 yrs.), MVA (2 yrs.), Certificate (Dance, Flute, Guitar, Painting, Sculpture, Singing, Vocal Music) (6 Months), Ph.D. (English), Ph.D. (Fine Arts), Ph.D. (Hindi)',
  },
  {
    code: 'POLSCI',
    name: 'Dept. of Political Science',
    description: 'MA (Political Science) (2 yrs.), Ph.D. (Political Science)',
  },
  {
    code: 'SOC',
    name: 'Dept. of Sociology',
    description: 'MA (Sociology) (2 yrs.), MSW (2 yrs.), Ph.D. (Social Work), Ph.D. (Sociology)',
  },
  // Faculty of Agriculture & Veterinary Sciences
  {
    code: 'AGRI',
    name: 'Dept. of Agriculture',
    description: 'B.Sc. (Agriculture) (4 yrs.), M.Sc. (Agronomy) (2 yrs.), Ph.D. (Agriculture)',
  },
  // Faculty of Paramedical and Health Science
  {
    code: 'PARAMED',
    name: 'Dept. of Paramedical',
    description: 'B.Sc. (Cardiac Care) (4 yrs.), BMLT (4 yrs.), BOT (4 yrs.), BRIT (4 yrs.), MRIT (2 yrs.), M.Sc. (MLT) (2 yrs.), Ph.D. (MLT)',
  },
  {
    code: 'PHYSIO',
    name: 'Dept. of Physiotherapy',
    description: 'BPT (4.5 yrs.), MPT (2 yrs.), Ph.D. (Physiotherapy)',
  },
  // Faculty of Pharmaceutical Sciences
  {
    code: 'PHARM',
    name: 'Dept. of Pharmacy',
    description: 'D. Pharmacy (2 yrs.), B. Pharmacy (4 yrs.), B. Pharmacy (Practice) (2 yrs.), M. Pharma (Pharmaceutics) (2 yrs.), M. Pharma (Quality Assurance) (2 yrs.), Ph.D. (Pharmacy)',
  },
  // Faculty of Alternative Therapy
  {
    code: 'ASTRO',
    name: 'Dept. of Astrology',
    description: 'BA (Astrology) (3 yrs.), MA (Astrology) (2 yrs.), MA (Vastu Shastra) (2 yrs.), Certificate (Astrology) (6 Months), Ph.D. (Astrology)',
  },
  {
    code: 'YOGA',
    name: 'Dept. of Yoga',
    description: 'BA (Yoga) (3 yrs.), MA (Yoga) (2 yrs.), PGD (Yoga) (1 yrs.), Certificate (Yoga) (6 Months), Ph.D. (Yoga)',
  },
  {
    code: 'GEN',
    name: 'General University Studies',
    description: 'Cross-disciplinary & Foundation Courses',
  },
];

const INITIAL_NOTES = [
  {
    id: '11111111-1111-4111-8111-111111111001',
    title: 'Data Structures & Algorithms — Trees, Graphs & Traversals',
    subject_name: 'Data Structures & Algorithms',
    unit_label: 'Unit 3 & 4',
    course_filter: 'B.TECH',
    semester: '3 SEM',
    department_code: 'CSE',
    summary:
      'Complete lecture notes covering Binary Search Trees, AVL rotations, BFS/DFS graph traversals, and Dijkstra shortest path with complexity analysis.',
    content_markdown:
      '## Trees & Graph Algorithms\n\n- **BST Operations**: Search, Insert, Delete in $O(h)$.\n- **AVL Rotations**: LL, RR, LR, RL balancing rules.\n- **Graph Traversals**: BFS uses a Queue ($O(V+E)$), DFS uses Stack/Recursion ($O(V+E)$).',
    resource_url: null,
    uploaded_by: null,
    uploaded_by_name: 'Department of CSE Academic Desk',
    is_published: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: '11111111-1111-4111-8111-111111111002',
    title: 'Programming in C & Problem Solving Fundamentals',
    subject_name: 'Programming for Problem Solving',
    unit_label: 'Unit 1 & 2',
    course_filter: 'BCA',
    semester: '1 SEM',
    department_code: 'CA',
    summary:
      'Pointers, arrays, recursion, structures, and memory allocation patterns for first-semester computing students.',
    content_markdown:
      '## C Programming Core Concepts\n\n- Storage classes (`auto`, `static`, `extern`, `register`)\n- Pointer arithmetic and dynamic allocation (`malloc`, `calloc`, `free`)\n- File I/O modes and error handling.',
    resource_url: null,
    uploaded_by: null,
    uploaded_by_name: 'Dept. of Computer Application Academic Desk',
    is_published: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: '11111111-1111-4111-8111-111111111003',
    title: 'Pharmaceutics I — Dosage Forms & Prescription Handling',
    subject_name: 'Pharmaceutics-I',
    unit_label: 'Unit 1',
    course_filter: 'B.PHARMACY',
    semester: '1 SEM',
    department_code: 'PHARM',
    summary:
      'Introduction to Indian Pharmacopoeia, posology calculations, powders, monophasic and biphasic liquid dosage forms.',
    content_markdown:
      "## Pharmaceutics I Overview\n\n- **Pharmacopoeia Standards**: IP, BP, USP monographs.\n- **Posology**: Young's rule, Clark's rule, Dilling's rule.\n- **Suspensions & Emulsions**: Flocculated vs deflocculated systems.",
    resource_url: null,
    uploaded_by: null,
    uploaded_by_name: 'Faculty of Pharmaceutical Sciences',
    is_published: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: '11111111-1111-4111-8111-111111111004',
    title: 'Pharmacology & Medicinal Chemistry Quick Reference',
    subject_name: 'Pharmacology-II',
    unit_label: 'Unit 2 & 3',
    course_filter: 'B.PHARMACY',
    semester: '5 SEM',
    department_code: 'PHARM',
    summary:
      'Cardiovascular drugs, diuretics, antihypertensives, and mechanism-of-action summary charts for semester exam preparation.',
    content_markdown:
      '## Cardiovascular Pharmacology\n\n- **ACE Inhibitors**: Enalapril, Ramipril — block conversion of Angiotensin I to II.\n- **Beta Blockers**: Propranolol, Atenolol, Metoprolol.\n- **Loop Diuretics**: Furosemide acting on thick ascending limb.',
    resource_url: null,
    uploaded_by: null,
    uploaded_by_name: 'Faculty of Pharmaceutical Sciences',
    is_published: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: '11111111-1111-4111-8111-111111111005',
    title: 'Financial Accounting & Corporate Reporting Standards',
    subject_name: 'Financial Accounting',
    unit_label: 'Unit 1–3',
    course_filter: 'B.COM',
    semester: '1 SEM',
    department_code: 'COMM',
    summary:
      'Double-entry bookkeeping, trial balance, bank reconciliation statements, and Ind-AS overview.',
    content_markdown:
      '## Financial Accounting Essentials\n\n- Accounting equation: $\\text{Assets} = \\text{Liabilities} + \\text{Equity}$\n- Depreciation methods: Straight-Line vs Written Down Value\n- Final accounts with adjustments.',
    resource_url: null,
    uploaded_by: null,
    uploaded_by_name: 'Dept. of Commerce',
    is_published: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: '11111111-1111-4111-8111-111111111006',
    title: 'Constitutional Law I — Fundamental Rights & Writ Jurisdiction',
    subject_name: 'Constitutional Law-I',
    unit_label: 'Unit 2',
    course_filter: 'BA-LLB',
    semester: '3 SEM',
    department_code: 'LAW',
    summary:
      'Detailed case briefs on Articles 12–35, basic structure doctrine, and writs under Articles 32 & 226.',
    content_markdown:
      '## Constitutional Law Notes\n\n- **Article 14**: Reasonable classification & arbitrariness test (*E.P. Royappa*, *Maneka Gandhi*).\n- **Article 21**: Procedure established by law vs Due process.\n- **Five Writs**: Habeas Corpus, Mandamus, Prohibition, Certiorari, Quo Warranto.',
    resource_url: null,
    uploaded_by: null,
    uploaded_by_name: 'Faculty of Legal Studies',
    is_published: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: '11111111-1111-4111-8111-111111111007',
    title: 'Principles of Agronomy & Soil Fertility Management',
    subject_name: 'Fundamentals of Agronomy',
    unit_label: 'Unit 1 & 2',
    course_filter: 'B.SC-AGRICULTURE',
    semester: '1 SEM',
    department_code: 'AGRI',
    summary:
      'Tillage systems, crop geometry, essential plant nutrients, and integrated nutrient management in semi-arid Rajasthan.',
    content_markdown:
      '## Agronomy Notes\n\n- Macro & micro nutrients (NPK, Ca, Mg, S, Zn, Fe, B)\n- Kharif vs Rabi cropping calendars\n- Soil moisture conservation practices.',
    resource_url: null,
    uploaded_by: null,
    uploaded_by_name: 'Faculty of Agriculture',
    is_published: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: '11111111-1111-4111-8111-111111111008',
    title: 'Academic Integrity & Examination Guidelines (All Departments)',
    subject_name: 'University Handbook',
    unit_label: 'General',
    course_filter: 'ALL',
    semester: 'ALL',
    department_code: 'GEN',
    summary:
      'University-wide academic calendar guidelines, attendance policy, and digital library access instructions for all enrolled students.',
    content_markdown:
      '## Mewar University Student Guidelines\n\n- Minimum 75% attendance required per semester.\n- Always verify your MUR ID and Roll No. on exam schedules.\n- Contact your department HOD for syllabus updates or missing notes.',
    resource_url: null,
    uploaded_by: null,
    uploaded_by_name: 'Office of Academic Affairs',
    is_published: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
];

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function loadSeedStudents() {
  const csvPath = path.join(ROOT, 'supabase', 'data', 'students.csv');
  if (!fs.existsSync(csvPath)) {
    return [
      {
        id: crypto.randomUUID(),
        s_no: 1,
        mur_id: 'MUR2601714',
        roll_no: '273630010001',
        full_name: 'SHREYA MISHRA',
        course_branch_sem_year: 'B.COM--1 SEM-1 YEAR',
        department_code: 'MGMT',
        room_no: '221',
        status: 'active',
        updated_at: new Date().toISOString(),
      },
    ];
  }

  const lines = fs
    .readFileSync(csvPath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean);
  const dedup = new Map();
  for (let i = 1; i < lines.length; i++) {
    const [sNoRaw, murRaw, rollRaw, nameRaw, courseRaw, roomRaw] = parseCsvLine(
      lines[i]
    );
    const murId = String(murRaw || '').trim().toUpperCase();
    if (!murId) continue;
    const course = String(courseRaw || '').trim() || null;
    dedup.set(murId, {
      id: crypto.randomUUID(),
      s_no: Number(sNoRaw) || i,
      mur_id: murId,
      roll_no: String(rollRaw || '').trim() || null,
      full_name: String(nameRaw || '').trim(),
      course_branch_sem_year: course,
      department_code: deriveDepartmentCode(course),
      room_no: String(roomRaw || '').trim() || null,
      status: 'active',
      updated_at: new Date().toISOString(),
    });
  }
  return Array.from(dedup.values());
}

const chiefLoginId = String(
  process.env.CHIEF_ADMIN_LOGIN_ID || 'ASHOKKUMARGADIYA301126'
)
  .trim()
  .toUpperCase();
const chiefPassword =
  process.env.CHIEF_ADMIN_PASSWORD || 'ASHOKKUMARGADIYA301126';
const chiefDisplayName = String(
  process.env.CHIEF_ADMIN_DISPLAY_NAME || 'Ashok Kumar Gadiya'
).trim();
const chiefEmail = `${chiefLoginId.toLowerCase()}@${env.staffAuthEmailDomain}`;
const chiefAuthId = crypto.randomUUID();
const chiefProfileId = crypto.randomUUID();
const nowIso = new Date().toISOString();

const mockState = {
  tables: {
    departments: INITIAL_DEPARTMENTS.map((d) => ({ ...d })),
    students: loadSeedStudents(),
    staff_profiles: [
      {
        id: chiefProfileId,
        auth_user_id: chiefAuthId,
        login_id: chiefLoginId,
        auth_email: chiefEmail,
        display_name: chiefDisplayName,
        role: 'chief_admin',
        is_teacher: false,
        status: 'active',
        department_code: null,
        created_by: null,
        created_at: nowIso,
      },
    ],
    system_bootstrap_state: [
      {
        id: 1,
        chief_admin_initialized: true,
        bootstrap_locked: true,
        initialized_at: nowIso,
        initialized_login_id: chiefLoginId,
      },
    ],
    academic_notes: INITIAL_NOTES.map((n) => ({ ...n })),
    teacher_subjects: [],
    notices: [],
    portal_messages: [],
    audit_logs: [],
  },
  authUsers: [
    {
      id: chiefAuthId,
      email: chiefEmail,
      password: chiefPassword,
      user_metadata: {
        login_id: chiefLoginId,
        display_name: chiefDisplayName,
        role: 'chief_admin',
      },
    },
  ],
  revokedTokens: new Set(),
  storageFiles: new Map(),
};

const UNIQUE_KEYS = {
  departments: ['code'],
  students: ['mur_id'],
  staff_profiles: ['login_id', 'auth_email'],
  system_bootstrap_state: ['id'],
};

function splitTopLevelOr(orExpr) {
  const parts = [];
  let cur = '';
  let depth = 0;
  for (let i = 0; i < orExpr.length; i++) {
    const ch = orExpr[i];
    if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;
    if (ch === ',' && depth === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function matchesOrExpression(row, orExpr) {
  const parts = splitTopLevelOr(orExpr);
  return parts.some((part) => {
    const isNullMatch = part.match(/^([^.]+)\.is\.null$/i);
    if (isNullMatch) {
      const [, col] = isNullMatch;
      return row[col] === null || row[col] === undefined;
    }
    const inMatch = part.match(/^([^.]+)\.in\.\((.*)\)$/i);
    if (inMatch) {
      const [, col, listRaw] = inMatch;
      const items = listRaw
        .split(',')
        .map((v) => v.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
      return items.includes(String(row[col] ?? ''));
    }
    const ilikeMatch = part.match(/^([^.]+)\.ilike\.%(.*)%$/i);
    if (ilikeMatch) {
      const [, col, needle] = ilikeMatch;
      const val = String(row[col] ?? '').toLowerCase();
      return val.includes(needle.toLowerCase());
    }
    const eqMatch = part.match(/^([^.]+)\.eq\.(.*)$/i);
    if (eqMatch) {
      const [, col, expected] = eqMatch;
      return String(row[col] ?? '') === expected;
    }
    return false;
  });
}

function projectRow(row, selectCols) {
  if (!selectCols || selectCols === '*') {
    return { ...row };
  }
  const cols = selectCols
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
  const out = {};
  for (const col of cols) {
    out[col] = row[col] !== undefined ? row[col] : null;
  }
  return out;
}

class MockQueryBuilder {
  constructor(tableName) {
    this.tableName = tableName;
    this.op = 'select';
    this.selectCols = '*';
    this.selectOpts = {};
    this.payload = null;
    this.upsertOpts = {};
    this.filters = [];
    this.orders = [];
    this.limitCount = null;
    this.expectSingle = null; // 'single' | 'maybeSingle' | null
    this.returnRowsAfterMutation = false;
  }

  select(cols = '*', opts = {}) {
    if (this.op === 'select') {
      this.selectCols = cols;
      this.selectOpts = opts || {};
    } else {
      this.selectCols = cols;
      this.selectOpts = opts || {};
      this.returnRowsAfterMutation = true;
    }
    return this;
  }

  insert(rows) {
    this.op = 'insert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  update(patch) {
    this.op = 'update';
    this.payload = patch;
    return this;
  }

  upsert(rows, opts = {}) {
    this.op = 'upsert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    this.upsertOpts = opts || {};
    return this;
  }

  delete() {
    this.op = 'delete';
    return this;
  }

  eq(col, val) {
    this.filters.push((row) => row[col] === val);
    return this;
  }

  in(col, vals) {
    const set = new Set(vals || []);
    this.filters.push((row) => set.has(row[col]));
    return this;
  }

  gt(col, val) {
    this.filters.push((row) => {
      if (row[col] === null || row[col] === undefined) return false;
      return String(row[col]) > String(val);
    });
    return this;
  }

  or(expr) {
    this.filters.push((row) => matchesOrExpression(row, expr));
    return this;
  }

  order(col, opts = {}) {
    this.orders.push({ col, ascending: opts.ascending !== false });
    return this;
  }

  limit(n) {
    this.limitCount = Number(n);
    return this;
  }

  single() {
    this.expectSingle = 'single';
    return this;
  }

  maybeSingle() {
    this.expectSingle = 'maybeSingle';
    return this;
  }

  _applyFilters(rows) {
    return rows.filter((row) => this.filters.every((fn) => fn(row)));
  }

  _applyOrders(rows) {
    if (!this.orders.length) return rows;
    return [...rows].sort((a, b) => {
      for (const { col, ascending } of this.orders) {
        const av = a[col];
        const bv = b[col];
        if (av === bv) continue;
        if (av === null || av === undefined) return ascending ? 1 : -1;
        if (bv === null || bv === undefined) return ascending ? -1 : 1;
        if (typeof av === 'number' && typeof bv === 'number') {
          return ascending ? av - bv : bv - av;
        }
        const cmp = String(av).localeCompare(String(bv));
        if (cmp !== 0) return ascending ? cmp : -cmp;
      }
      return 0;
    });
  }

  _finalizeRows(rows, totalCount = rows.length) {
    let out = rows.map((r) => projectRow(r, this.selectCols));
    if (this.expectSingle === 'single') {
      if (out.length === 0) {
        return {
          data: null,
          error: { message: 'Row not found', code: 'PGRST116' },
        };
      }
      return { data: out[0], error: null };
    }
    if (this.expectSingle === 'maybeSingle') {
      return { data: out[0] ?? null, error: null };
    }
    if (this.selectOpts?.head) {
      return {
        data: null,
        count: totalCount,
        error: null,
      };
    }
    return {
      data: out,
      count: this.selectOpts?.count ? totalCount : undefined,
      error: null,
    };
  }

  async _execute() {
    const table = mockState.tables[this.tableName];
    if (!table) {
      return {
        data: null,
        error: { message: `Table ${this.tableName} does not exist`, code: '42P01' },
      };
    }

    if (this.op === 'select') {
      const matched = this._applyFilters(table);
      const totalCount = matched.length;
      let ordered = this._applyOrders(matched);
      if (this.limitCount !== null && !Number.isNaN(this.limitCount)) {
        ordered = ordered.slice(0, this.limitCount);
      }
      return this._finalizeRows(ordered, totalCount);
    }

    if (this.op === 'insert') {
      const inserted = [];
      const uniqueCols = UNIQUE_KEYS[this.tableName] || [];
      for (const item of this.payload) {
        for (const col of uniqueCols) {
          if (item[col] !== undefined && item[col] !== null) {
            const dup = table.find((r) => r[col] === item[col]);
            if (dup) {
              return {
                data: null,
                error: {
                  message: `Duplicate value for ${col}: ${item[col]}`,
                  code: '23505',
                },
              };
            }
          }
        }
        const row = {
          id: item.id || (this.tableName === 'departments' ? undefined : crypto.randomUUID()),
          created_at: item.created_at || new Date().toISOString(),
          updated_at: item.updated_at || new Date().toISOString(),
          ...item,
        };
        if (row.id === undefined) delete row.id;
        table.push(row);
        inserted.push(row);
      }
      return this.returnRowsAfterMutation
        ? this._finalizeRows(inserted)
        : { data: null, error: null };
    }

    if (this.op === 'upsert') {
      const conflictCol = this.upsertOpts?.onConflict || 'id';
      const affected = [];
      for (const item of this.payload) {
        const keyVal = item[conflictCol];
        const existing =
          keyVal !== undefined ? table.find((r) => r[conflictCol] === keyVal) : null;
        if (existing) {
          Object.assign(existing, item, {
            updated_at: item.updated_at || new Date().toISOString(),
          });
          affected.push(existing);
        } else {
          const row = {
            id:
              item.id ||
              (this.tableName === 'departments' ? undefined : crypto.randomUUID()),
            created_at: item.created_at || new Date().toISOString(),
            updated_at: item.updated_at || new Date().toISOString(),
            ...item,
          };
          if (row.id === undefined) delete row.id;
          table.push(row);
          affected.push(row);
        }
      }
      return this.returnRowsAfterMutation
        ? this._finalizeRows(affected)
        : { data: null, error: null };
    }

    if (this.op === 'update') {
      const matched = this._applyFilters(table);
      for (const row of matched) {
        Object.assign(row, this.payload, {
          updated_at: this.payload.updated_at || new Date().toISOString(),
        });
      }
      return this.returnRowsAfterMutation
        ? this._finalizeRows(matched)
        : { data: null, error: null };
    }

    if (this.op === 'delete') {
      const matched = this._applyFilters(table);
      const matchedSet = new Set(matched);
      mockState.tables[this.tableName] = table.filter((r) => !matchedSet.has(r));
      return this.returnRowsAfterMutation
        ? this._finalizeRows(matched)
        : { data: null, error: null };
    }

    return { data: null, error: null };
  }

  then(onFulfilled, onRejected) {
    return this._execute().then(onFulfilled, onRejected);
  }
}

function issueSessionForUser(user) {
  const access_token = jwt.sign(
    { sub: user.id, email: user.email, kind: 'mock_access' },
    env.studentSessionSecret,
    { expiresIn: '2h' }
  );
  const refresh_token = jwt.sign(
    { sub: user.id, email: user.email, kind: 'mock_refresh' },
    env.studentSessionSecret,
    { expiresIn: '7d' }
  );
  return {
    access_token,
    refresh_token,
    expires_in: 7200,
  };
}

const mockAuth = {
  async getUser(accessToken) {
    try {
      if (!accessToken || mockState.revokedTokens.has(accessToken)) {
        return { data: { user: null }, error: { message: 'Invalid token' } };
      }
      const payload = jwt.verify(accessToken, env.studentSessionSecret);
      if (payload.kind !== 'mock_access') {
        return { data: { user: null }, error: { message: 'Invalid token' } };
      }
      const user = mockState.authUsers.find((u) => u.id === payload.sub);
      if (!user) {
        return { data: { user: null }, error: { message: 'User not found' } };
      }
      return {
        data: { user: { id: user.id, email: user.email, user_metadata: user.user_metadata } },
        error: null,
      };
    } catch (err) {
      return { data: { user: null }, error: { message: err.message } };
    }
  },

  async signInWithPassword({ email, password }) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = mockState.authUsers.find(
      (u) => u.email.toLowerCase() === normalizedEmail
    );
    if (!user || user.password !== password) {
      return {
        data: { user: null, session: null },
        error: { message: 'Invalid login credentials' },
      };
    }
    const session = issueSessionForUser(user);
    return {
      data: {
        user: { id: user.id, email: user.email, user_metadata: user.user_metadata },
        session,
      },
      error: null,
    };
  },

  async refreshSession({ refresh_token }) {
    try {
      if (!refresh_token || mockState.revokedTokens.has(refresh_token)) {
        return { data: { user: null, session: null }, error: { message: 'Invalid refresh token' } };
      }
      const payload = jwt.verify(refresh_token, env.studentSessionSecret);
      if (payload.kind !== 'mock_refresh') {
        return { data: { user: null, session: null }, error: { message: 'Invalid refresh token' } };
      }
      const user = mockState.authUsers.find((u) => u.id === payload.sub);
      if (!user) {
        return { data: { user: null, session: null }, error: { message: 'User not found' } };
      }
      const session = issueSessionForUser(user);
      return {
        data: {
          user: { id: user.id, email: user.email, user_metadata: user.user_metadata },
          session,
        },
        error: null,
      };
    } catch (err) {
      return { data: { user: null, session: null }, error: { message: err.message } };
    }
  },

  admin: {
    async createUser({ email, password, user_metadata = {} }) {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      if (mockState.authUsers.some((u) => u.email.toLowerCase() === normalizedEmail)) {
        return {
          data: { user: null },
          error: { message: 'User with this email already exists' },
        };
      }
      const user = {
        id: crypto.randomUUID(),
        email: normalizedEmail,
        password,
        user_metadata,
      };
      mockState.authUsers.push(user);
      return {
        data: { user: { id: user.id, email: user.email, user_metadata: user.user_metadata } },
        error: null,
      };
    },

    async updateUserById(authUserId, { password }) {
      const user = mockState.authUsers.find((u) => u.id === authUserId);
      if (!user) {
        return { data: null, error: { message: 'User not found' } };
      }
      if (password) {
        user.password = password;
      }
      return { data: { user: { id: user.id, email: user.email } }, error: null };
    },

    async deleteUser(authUserId) {
      mockState.authUsers = mockState.authUsers.filter((u) => u.id !== authUserId);
      mockState.tables.staff_profiles = mockState.tables.staff_profiles.filter(
        (p) => p.auth_user_id !== authUserId
      );
      return { data: null, error: null };
    },

    async signOut(accessToken) {
      if (accessToken) {
        mockState.revokedTokens.add(accessToken);
      }
      return { error: null };
    },
  },
};

const mockStorage = {
  from() {
    return {
      async createSignedUploadUrl(storagePath) {
        return {
          data: {
            signedUrl: `/api/mock-storage/${encodeURIComponent(storagePath)}`,
            token: 'mock-upload-token',
          },
          error: null,
        };
      },
      async upload(storagePath, buffer, options = {}) {
        saveMockStorageFile(
          storagePath,
          Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || ''),
          options?.contentType || 'application/octet-stream'
        );
        return { data: { path: storagePath }, error: null };
      },
      getPublicUrl(storagePath) {
        return {
          data: {
            publicUrl: `/api/mock-storage/${encodeURIComponent(storagePath)}`,
          },
        };
      },
    };
  },
};

export function createMockSupabaseClient() {
  return {
    from(tableName) {
      return new MockQueryBuilder(tableName);
    },
    auth: mockAuth,
    storage: mockStorage,
  };
}

export function saveMockStorageFile(storagePath, buffer, contentType) {
  mockState.storageFiles.set(storagePath, {
    buffer,
    contentType: contentType || 'application/octet-stream',
  });
}

export function getMockStorageFile(storagePath) {
  return mockState.storageFiles.get(storagePath) || null;
}
