import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateEnv } from '../config/env.js';
import { supabaseAdmin } from '../config/supabase.js';
import { deriveDepartmentCode } from '../utils/courseParser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');

const DEPARTMENTS = [
  { code: 'COMM', name: 'Dept. of Commerce', description: 'B. Com (3 yrs.), M.Com (2 yrs.), Ph.D. (Commerce)' },
  { code: 'MGMT', name: 'Dept. of Management', description: 'BBA (3 yrs.), BBA-MBA (4 yrs.), MBA (2 yrs.), Ph.D. (Management)' },
  { code: 'CA', name: 'Dept. of Computer Application', description: 'BCA (3 yrs.), BCA-MCA (5 yrs.), MCA (2 yrs.), PGDCA (1 yrs.), Ph.D. (CSSS)' },
  { code: 'LAW', name: 'Dept. of Law', description: 'BA-LLB (5 yrs.), BBA-LLB (5 yrs.), LLB (3 yrs.), LLM (2 yrs.), Ph.D. (Law)' },
  { code: 'EDU', name: 'Dept. of Education', description: 'D.El.Ed. (2 yrs.), B.Ed. (2 yrs.), MA (Education) (2 yrs.), Ph.D. (Education)' },
  { code: 'PSY', name: 'Dept. of Psychology', description: 'MA (Psychology) (2 yrs.), Ph.D. (Psychology)' },
  { code: 'PHYSED', name: 'Dept. of Physical Education', description: 'B.P.Ed. (2 yrs.), BPES (3 yrs.), MPES (2 yrs.), Ph.D. (Physical Education)' },
  { code: 'CHEM', name: 'Dept. of Chemical Engineering', description: 'B.Tech. (Chemical Eng.) (4 yrs.), B.Tech. (Petrochemical) (4 yrs.), M.Tech. (Cement & Ceramics) (2 yrs.), M.Tech. (EVS & Engineering) (2 yrs.), Ph.D. (Chemical)' },
  { code: 'CIVIL', name: 'Dept. of Civil Engineering', description: 'Diploma (Civil) (3 yrs.), B.Tech. (Civil) (4 yrs.), M.Tech. (CTM) (2 yrs.), M.Tech. (Environmental Engineering) (2 yrs.), M.Tech. (Structural) (2 yrs.), M.Tech. (Transportation) (2 yrs.), Ph.D. (Civil)' },
  { code: 'CSE', name: 'Dept. of Computer Science and Engineering', description: 'Diploma (CSE) (3 yrs.), B.Tech. (CSE) (4 yrs.), M.Tech. (CSE) (2 yrs.), M.Tech. (Data Science) (2 yrs.), Ph.D. (CSE)' },
  { code: 'ECE', name: 'Dept. of Electronics and Communication Engineering', description: 'B.Tech. (ECE) (4 yrs.), M.Tech. (Dig. Comm.) (2 yrs.), M.Tech. (VLSI) (2 yrs.), Ph.D. (ECE)' },
  { code: 'EE', name: 'Dept. of Electrical Engineering', description: 'Diploma (EE) (3 yrs.), B.Tech. (EE) (4 yrs.), B.Tech. (EEE) (4 yrs.), M.Tech. (PED) (2 yrs.), M.Tech. (Power System) (2 yrs.), M.Tech. (Renewable Energy) (2 yrs.), Ph.D. (EE)' },
  { code: 'MECH', name: 'Dept. of Mechanical Engineering', description: 'Diploma (Mechanical) (3 yrs.), B.Tech. (Mechanical) (4 yrs.), M.Tech. (Manufacturing) (2 yrs.), M.Tech. (Production Engineering) (2 yrs.), M.Tech. (Thermal) (2 yrs.), Ph.D. (Mechanical)' },
  { code: 'MINING', name: 'Dept. of Mining Engineering', description: 'Diploma (Mining) (3 yrs.), B.Tech. (Mining) (4 yrs.)' },
  { code: 'CHEM_SCI', name: 'Dept. of Chemistry', description: 'B.Sc. (Chemistry) (3 yrs.), M.Sc. (Industrial Chemistry) (2 yrs.), M.Sc. (Organic Chemistry) (2 yrs.), M.Sc. (Analytical Chemistry) (2 yrs.), Ph.D. (Chemistry)' },
  { code: 'LIFE_SCI', name: 'Dept. of Life Science', description: 'B.Sc. (BCZ) (3 yrs.), B.Sc. (Bio-Tech) (3 yrs.), B.Sc. (Microbiology) (3 yrs.), M.Sc. (Biochemistry) (2 yrs.), M.Sc. (Bio-Tech) (2 yrs.), M.Sc. (Botany) (2 yrs.), M.Sc. (EVS) (2 yrs.), M.Sc. (Microbiology) (2 yrs.), M.Sc. (Zoology) (2 yrs.), Ph.D. (Biochemistry), Ph.D. (Bio-Tech), Ph.D. (Botany), Ph.D. (EVS), Ph.D. (Microbiology), Ph.D. (Zoology)' },
  { code: 'MATHS', name: 'Dept. of Maths', description: 'M.Sc. (Maths) (2 yrs.), Ph.D. (Maths)' },
  { code: 'PHYSICS', name: 'Dept. of Physics', description: 'M.Sc. (Physics) (2 yrs.), Ph.D. (Physics)' },
  { code: 'SCI', name: 'General Science & Aviation', description: 'B.Sc. (General PCM) (3 yrs.), B.Sc. (Aircraft Maintenance) (4 yrs.)' },
  { code: 'ECON', name: 'Dept. of Economics', description: 'MA (Economics) (2 yrs.), Ph.D. (Economics)' },
  { code: 'GEOG', name: 'Dept. of Geography', description: 'MA (Geography) (2 yrs.), Ph.D. (Geography)' },
  { code: 'HIST', name: 'Dept. of History', description: 'MA (History) (2 yrs.), Ph.D. (History)' },
  { code: 'HUM', name: 'Dept. of Humanities', description: 'BA (3 yrs.), BPA (4 yrs.), BVA (4 yrs.), MA (English) (2 yrs.), MA (Hindi) (2 yrs.), MPA (2 yrs.), MVA (2 yrs.), Certificate (Dance, Flute, Guitar, Painting, Sculpture, Singing, Vocal Music) (6 Months), Ph.D. (English), Ph.D. (Fine Arts), Ph.D. (Hindi)' },
  { code: 'POLSCI', name: 'Dept. of Political Science', description: 'MA (Political Science) (2 yrs.), Ph.D. (Political Science)' },
  { code: 'SOC', name: 'Dept. of Sociology', description: 'MA (Sociology) (2 yrs.), MSW (2 yrs.), Ph.D. (Social Work), Ph.D. (Sociology)' },
  { code: 'AGRI', name: 'Dept. of Agriculture', description: 'B.Sc. (Agriculture) (4 yrs.), M.Sc. (Agronomy) (2 yrs.), Ph.D. (Agriculture)' },
  { code: 'PARAMED', name: 'Dept. of Paramedical', description: 'B.Sc. (Cardiac Care) (4 yrs.), BMLT (4 yrs.), BOT (4 yrs.), BRIT (4 yrs.), MRIT (2 yrs.), M.Sc. (MLT) (2 yrs.), Ph.D. (MLT)' },
  { code: 'PHYSIO', name: 'Dept. of Physiotherapy', description: 'BPT (4.5 yrs.), MPT (2 yrs.), Ph.D. (Physiotherapy)' },
  { code: 'PHARM', name: 'Dept. of Pharmacy', description: 'D. Pharmacy (2 yrs.), B. Pharmacy (4 yrs.), B. Pharmacy (Practice) (2 yrs.), M. Pharma (Pharmaceutics) (2 yrs.), M. Pharma (Quality Assurance) (2 yrs.), Ph.D. (Pharmacy)' },
  { code: 'ASTRO', name: 'Dept. of Astrology', description: 'BA (Astrology) (3 yrs.), MA (Astrology) (2 yrs.), MA (Vastu Shastra) (2 yrs.), Certificate (Astrology) (6 Months), Ph.D. (Astrology)' },
  { code: 'YOGA', name: 'Dept. of Yoga', description: 'BA (Yoga) (3 yrs.), MA (Yoga) (2 yrs.), PGD (Yoga) (1 yrs.), Certificate (Yoga) (6 Months), Ph.D. (Yoga)' },
  { code: 'GEN', name: 'General University Studies', description: 'Cross-disciplinary & Foundation Courses' },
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

async function main() {
  validateEnv();

  console.log('1/2 Seeding departments...');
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
      department_code: deriveDepartmentCode(courseRaw),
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
