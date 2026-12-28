import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateEnv } from '../config/env.js';
import { supabaseAdmin } from '../config/supabase.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');

const DEPARTMENTS = [
  { code: 'CSE', name: 'Computer Science & Information Technology', description: 'B.Tech CSE/AI&ML/AI&DS/IT, BCA, MCA, B.Sc/M.Sc CS & IT, Diploma CSE' },
  { code: 'PHARM', name: 'Faculty of Pharmaceutical Sciences', description: 'B.Pharmacy & M.Pharmacy (Pharmaceutics, Quality Assurance)' },
  { code: 'MGMT', name: 'Faculty of Management & Commerce', description: 'BBA, MBA, BBA-MBA, B.Com, M.Com, BHM, BHMCT' },
  { code: 'LAW', name: 'Faculty of Legal Studies', description: 'BA-LLB, BBA-LLB, LLB, LLM' },
  { code: 'AGRI', name: 'Faculty of Agriculture & Veterinary Sciences', description: 'B.Sc Agriculture, Horticulture, Forestry, M.Sc Agronomy & Soil Science' },
  { code: 'CIVIL', name: 'Civil Engineering', description: 'B.Tech, M.Tech & Diploma in Civil, Structural & Transportation Engineering' },
  { code: 'EE', name: 'Electrical & Electronics Engineering', description: 'B.Tech, M.Tech & Diploma in Electrical, ECE, EEE & VLSI' },
  { code: 'MECH', name: 'Mechanical Engineering', description: 'B.Tech, M.Tech & Diploma in Mechanical, Thermal & Manufacturing' },
  { code: 'MINING', name: 'Mining Engineering', description: 'B.Tech, M.Tech & Diploma in Mining Engineering' },
  { code: 'CHEM', name: 'Chemical & Petrochemical Engineering', description: 'B.Tech, M.Tech & Diploma in Chemical, Polymer & Cement Engineering' },
  { code: 'ENG', name: 'General Engineering & Sciences', description: 'Common Engineering & Applied Foundations' },
  { code: 'SCI', name: 'Faculty of Basic & Applied Sciences', description: 'B.Sc & M.Sc Physics, Chemistry, Biotechnology, Microbiology, Zoology, Botany' },
  { code: 'NURS', name: 'Faculty of Nursing & Allied Health', description: 'B.Sc Nursing & Allied Health Sciences' },
  { code: 'ARTS', name: 'Faculty of Humanities, Social Sciences & Media', description: 'BA, MA, BJMC & Yoga Studies' },
  { code: 'FINEARTS', name: 'Faculty of Performing & Visual Arts', description: 'BPA, BVA, MPA & MVA' },
  { code: 'PHYSED', name: 'Physical Education & Sports', description: 'B.P.Ed & B.P.E.S' },
  { code: 'GEN', name: 'General University Studies', description: 'Cross-disciplinary & Foundation Courses' },
];

const STARTER_NOTES = [
  {
    id: '11111111-1111-4111-8111-111111111001',
    title: 'Data Structures & Algorithms — Trees, Graphs & Traversals',
    subject_name: 'Data Structures & Algorithms',
    unit_label: 'Unit 3 & 4',
    course_filter: 'B.TECH',
    semester: '3 SEM',
    department_code: 'CSE',
    summary: 'Complete lecture notes covering Binary Search Trees, AVL rotations, BFS/DFS graph traversals, and Dijkstra shortest path.',
    content_markdown: '## Trees & Graph Algorithms\n\n- **BST Operations**: Search, Insert, Delete in O(h).\n- **AVL Rotations**: LL, RR, LR, RL balancing rules.\n- **Graph Traversals**: BFS uses a Queue O(V+E), DFS uses Stack/Recursion O(V+E).',
    uploaded_by_name: 'Department of CSE Academic Desk',
    is_published: true,
  },
  {
    id: '11111111-1111-4111-8111-111111111002',
    title: 'Programming in C & Problem Solving Fundamentals',
    subject_name: 'Programming for Problem Solving',
    unit_label: 'Unit 1 & 2',
    course_filter: 'BCA',
    semester: '1 SEM',
    department_code: 'CSE',
    summary: 'Pointers, arrays, recursion, structures, and memory allocation patterns for first-semester computing students.',
    content_markdown: '## C Programming Core Concepts\n\n- Storage classes (auto, static, extern, register)\n- Pointer arithmetic and dynamic allocation (malloc, calloc, free)\n- File I/O modes and error handling.',
    uploaded_by_name: 'Department of CSE Academic Desk',
    is_published: true,
  },
  {
    id: '11111111-1111-4111-8111-111111111003',
    title: 'Pharmaceutics I — Dosage Forms & Prescription Handling',
    subject_name: 'Pharmaceutics-I',
    unit_label: 'Unit 1',
    course_filter: 'B.PHARMACY',
    semester: '1 SEM',
    department_code: 'PHARM',
    summary: 'Introduction to Indian Pharmacopoeia, posology calculations, powders, monophasic and biphasic liquid dosage forms.',
    content_markdown: "## Pharmaceutics I Overview\n\n- **Pharmacopoeia Standards**: IP, BP, USP monographs.\n- **Posology**: Young's rule, Clark's rule, Dilling's rule.",
    uploaded_by_name: 'Faculty of Pharmaceutical Sciences',
    is_published: true,
  },
  {
    id: '11111111-1111-4111-8111-111111111008',
    title: 'Academic Integrity & Examination Guidelines (All Departments)',
    subject_name: 'University Handbook',
    unit_label: 'General',
    course_filter: 'ALL',
    semester: 'ALL',
    department_code: 'GEN',
    summary: 'University-wide academic calendar guidelines, attendance policy, and digital library access instructions for all enrolled students.',
    content_markdown: '## Mewar University Student Guidelines\n\n- Minimum 75% attendance required per semester.\n- Always verify your MUR ID and Roll No. on exam schedules.',
    uploaded_by_name: 'Office of Academic Affairs',
    is_published: true,
  },
];

function getDeptCode(course) {
  const c = String(course || '').toUpperCase();
  if (/B\.PHARMACY|M\.PHARMACY/.test(c)) return 'PHARM';
  if (/B\.TECH|M\.TECH|DIPLOMA/.test(c)) {
    if (/COMPUTER|INFORMATION TECHNOLOGY|ARTIFICIAL INTELLIGENCE|DATA SCIENCE|BCA|MCA/.test(c)) return 'CSE';
    if (/CIVIL|STRUCTURAL|TRANSPORTATION|CONSTRUCTION/.test(c)) return 'CIVIL';
    if (/ELECTRICAL|ELECTRONICS|VLSI|INSTRUMENTATION/.test(c)) return 'EE';
    if (/MECHANICAL|MANUFACTURING|THERMAL/.test(c)) return 'MECH';
    if (/MINING|MINE/.test(c)) return 'MINING';
    if (/CHEMICAL|PETROCHEMICAL|POLYMER|CEMENT/.test(c)) return 'CHEM';
    return 'ENG';
  }
  if (/^BCA|^MCA/.test(c)) return 'CSE';
  if (/AGRICULTURE|HORTICULTURE|FORESTRY|AGRONOMY|FRUIT SCIENCE|VEGETABLE SCIENCE|SOIL SCIENCE|PLANT PATHOLOGY/.test(c)) return 'AGRI';
  if (/LLB|LLM/.test(c)) return 'LAW';
  if (/BBA|MBA|B\.COM|M\.COM|BHM/.test(c)) return 'MGMT';
  if (/B\.SC|M\.SC/.test(c)) {
    if (/COMPUTER SCIENCE|INFORMATION TECHNOLOGY/.test(c)) return 'CSE';
    if (/NURSING/.test(c)) return 'NURS';
    return 'SCI';
  }
  if (/BPED|BPES/.test(c)) return 'PHYSED';
  if (/BPA|BVA|MPA|MVA/.test(c)) return 'FINEARTS';
  if (/BJMC|BA|MA|PG DIPLOMA/.test(c)) return 'ARTS';
  return 'GEN';
}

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

async function main() {
  validateEnv();

  console.log('1/3 Seeding departments...');
  const { error: deptErr } = await supabaseAdmin
    .from('departments')
    .upsert(DEPARTMENTS, { onConflict: 'code' });
  if (deptErr) {
    throw new Error(`Departments seed failed (ensure 001_schema_and_rls.sql is applied first): ${deptErr.message}`);
  }
  console.log(`Seeded ${DEPARTMENTS.length} departments.`);

  console.log('2/2 Reading supabase/data/students.csv...');
  const csvPath = path.join(ROOT, 'supabase', 'data', 'students.csv');
  const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/).filter(Boolean);
  const dedup = new Map();

  for (let i = 1; i < lines.length; i++) {
    const [sNoRaw, murRaw, rollRaw, nameRaw, courseRaw, roomRaw] = parseCsvLine(lines[i]);
    const murId = String(murRaw || '').trim().toUpperCase();
    if (!murId) continue;
    dedup.set(murId, {
      s_no: Number(sNoRaw) || null,
      mur_id: murId,
      roll_no: String(rollRaw || '').trim() || null,
      full_name: String(nameRaw || '').trim(),
      course_branch_sem_year: String(courseRaw || '').trim() || null,
      department_code: getDeptCode(courseRaw),
      room_no: String(roomRaw || '').trim() || null,
      status: 'active',
    });
  }

  const students = Array.from(dedup.values());
  const batchSize = 500;
  for (let i = 0; i < students.length; i += batchSize) {
    const batch = students.slice(i, i + batchSize);
    const { error } = await supabaseAdmin
      .from('students')
      .upsert(batch, { onConflict: 'mur_id' });
    if (error) throw new Error(`Student batch ${i} failed: ${error.message}`);
    console.log(`Upserted students ${i + 1}..${Math.min(i + batchSize, students.length)}`);
  }

  console.log(`Done! Total unique students seeded: ${students.length}`);
}

main().catch((err) => {
  console.error('[Seed Error]', err?.message || err);
  process.exit(1);
});
