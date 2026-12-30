/**
 * Shared course, semester, year, and department parsing utilities.
 */

export function deriveDepartmentCode(course) {
  const c = String(course || '').toUpperCase().trim();
  if (!c) return 'GEN';

  // Faculty of Pharmaceutical Sciences
  if (/B\.PHARM|M\.PHARM|D\.PHARM|\bPHARMACY\b/.test(c)) return 'PHARM';

  // Faculty of Legal Studies
  if (/\bLLB\b|\bLLM\b/.test(c)) return 'LAW';

  // Faculty of Computer Science and System Studies (Dept. of Computer Application)
  if (/^BCA|^MCA|\bPGDCA\b/.test(c)) return 'CA';

  // Faculty of Management and Commerce
  if (/B\.COM|M\.COM/.test(c)) return 'COMM';
  if (/\bBBA\b|\bMBA\b|\bBHM\b|\bBHMCT\b/.test(c)) return 'MGMT';

  // Faculty of Education & Psychology
  if (/D\.EL\.ED|B\.ED|MA-EDUCATION|M\.ED/.test(c)) return 'EDU';
  if (/PSYCHOLOGY/.test(c)) return 'PSY';
  if (/\bBPED\b|\bBPES\b|\bMPES\b|B\.P\.ED/.test(c)) return 'PHYSED';

  // Faculty of Paramedical and Health Science
  if (/\bBPT\b|\bMPT\b|PHYSIOTHERAPY/.test(c)) return 'PHYSIO';
  if (/NURSING|CARDIAC CARE|\bBMLT\b|\bBOT\b|\bBRIT\b|\bMRIT\b|\bMLT\b|PARAMEDICAL/.test(c)) return 'PARAMED';

  // Faculty of Alternative Therapy
  if (/ASTROLOGY|VASTU/.test(c)) return 'ASTRO';
  if (/YOGA/.test(c)) return 'YOGA';

  // Faculty of Engineering and Technology
  if (/B\.TECH|M\.TECH|DIPLOMA/.test(c)) {
    if (/MINING|\bMINE\b/.test(c)) return 'MINING';
    if (/CHEMICAL|PETROCHEMICAL|POLYMER|CEMENT/.test(c)) return 'CHEM';
    if (/CIVIL|STRUCTURAL|TRANSPORTATION|CONSTRUCTION|\bCTM\b|ENVIRONMENTAL/.test(c)) return 'CIVIL';
    if (/COMPUTER|INFORMATION TECHNOLOGY|ARTIFICIAL INTELLIGENCE|DATA SCIENCE/.test(c)) return 'CSE';
    if (/ELECTRONICS & COMMUNICATION|ELECTRONICS AND COMMUNICATION|\bVLSI\b|DIG\. COMM/.test(c)) return 'ECE';
    if (/ELECTRICAL|INSTRUMENTATION/.test(c)) return 'EE';
    if (/MECHANICAL|MANUFACTURING|THERMAL|PRODUCTION/.test(c)) return 'MECH';
    return 'CSE';
  }

  // Faculty of Agriculture & Veterinary Sciences
  if (/AGRICULTURE|HORTICULTURE|FORESTRY|AGRONOMY|FRUIT SCIENCE|VEGETABLE SCIENCE|SOIL SCIENCE|PLANT PATHOLOGY/.test(c)) {
    return 'AGRI';
  }

  // Faculty of Science & Technology
  if (/B\.SC|M\.SC/.test(c)) {
    if (/COMPUTER SCIENCE|INFORMATION TECHNOLOGY/.test(c)) return 'CA';
    if (/BIO-TECHNOLOGY|BIO-CHEMISTRY|BOTANY|ZOOLOGY|MICRO-BIOLOGY|MICROBIOLOGY|ENVIRONMENTAL SCIENCE|\bBCZ\b/.test(c)) {
      return 'LIFE_SCI';
    }
    if (/CHEMISTRY/.test(c)) return 'CHEM_SCI';
    if (/PHYSICS/.test(c)) return 'PHYSICS';
    if (/MATHS|MATHEMATICS|STATISTICS/.test(c)) return 'MATHS';
    return 'SCI';
  }

  // Faculty of Humanities, Social Science & Fine Arts
  if (/ECONOMICS/.test(c)) return 'ECON';
  if (/GEOGRAPHY/.test(c)) return 'GEOG';
  if (/HISTORY/.test(c)) return 'HIST';
  if (/POLITICAL SCIENCE/.test(c)) return 'POLSCI';
  if (/SOCIOLOGY|SOCIAL WORK|MSW/.test(c)) return 'SOC';
  if (/BJMC|JOURNALISM|^BA-|^MA-|^BPA-|^BVA-|^MPA-|^MVA-/.test(c)) return 'HUM';

  return 'GEN';
}

export function parseStudentCourseInfo(courseBranchSemYear) {
  const raw = String(courseBranchSemYear || '').trim().toUpperCase();
  if (!raw) {
    return { raw: '', program: '', branch: '', semester: '', year: '' };
  }

  const semMatch = raw.match(/(\d+\s*SEM)/i);
  const yearMatch = raw.match(/(\d+\s*YEAR)/i);
  const semester = semMatch ? semMatch[1].replace(/\s+/g, ' ').trim() : '';
  let year = yearMatch ? yearMatch[1].replace(/\s+/g, ' ').trim() : '';

  // Derive year from semester if year wasn't explicitly present
  if (!year && semester) {
    const semNum = parseInt(semester, 10);
    if (semNum >= 1) {
      year = `${Math.ceil(semNum / 2)} YEAR`;
    }
  }

  // Extract program prefix (handles BCA--1 SEM, BA-LLB--1 SEM, B.TECH-CSE-3 SEM, etc.)
  const beforeSem = raw.split(/--\d+\s*SEM|-\d+\s*SEM/i)[0].trim();
  const knownMultiPrograms = [
    'BA-LLB',
    'BBA-LLB',
    'BBA-MBA',
    'BCA-MCA',
    'B.SC-AGRICULTURE',
    'B.SC-FORESTRY',
    'B.SC-HORTICULTURE',
    'B.SC-NURSING',
    'B.SC-CARDIAC CARE',
    'B.SC-AIRCRAFT MAINTENANCE',
    'B.SC-BIO-TECHNOLOGY',
    'B.SC-COMPUTER SCIENCE',
    'B.SC-INFORMATION TECHNOLOGY',
    'PG DIPLOMA',
    'PGDCA',
  ];

  let program = beforeSem.split('-')[0].trim();
  for (const multi of knownMultiPrograms) {
    if (beforeSem.startsWith(multi)) {
      program = multi;
      break;
    }
  }

  const currentSem = semester ? parseInt(semester, 10) || null : null;
  const currentYear = year
    ? parseInt(year, 10) || 1
    : currentSem
      ? Math.ceil(currentSem / 2)
      : 1;
  const rawDuration = getCourseDurationYears(program, beforeSem);
  const durationYears = Math.max(rawDuration, currentYear || 1);

  return {
    raw,
    program,
    branch: beforeSem,
    semester,
    year,
    currentSem,
    currentYear,
    durationYears,
  };
}

export function getCourseDurationYears(program, branch = '', departmentCode = '') {
  const prog = String(program || '').trim().toUpperCase();
  const full = String(branch || prog).trim().toUpperCase();
  const dept = String(departmentCode || '').trim().toUpperCase();

  // 5-Year Integrated & Dual-Degree Programmes
  if (
    /^(BA-LLB|BBA-LLB|BCA-MCA|BBA-MBA)\b/.test(prog) ||
    /\b(BA-LLB|BBA-LLB|BCA-MCA|BBA-MBA)\b/.test(full)
  ) {
    return 5;
  }

  // 1-Year PG Diploma / Certificate Programmes
  if (/^(PGDCA|PG DIPLOMA|PGD)\b/.test(prog) || /\b(PGDCA|PG DIPLOMA)\b/.test(full)) {
    return 1;
  }

  // 4-Year Professional / Technical / Honours / Agricultural / Health Programmes
  if (
    /^(B\.TECH|B\.PHARMACY|B\.PHARM|B\.SC-AGRICULTURE|B\.SC-FORESTRY|B\.SC-HORTICULTURE|B\.SC-NURSING|B\.SC-CARDIAC CARE|B\.SC-AIRCRAFT MAINTENANCE|BMLT|BOT|BRIT|BPT|BPA|BVA|BHM|BHMCT)\b/.test(
      prog
    ) ||
    /\b(B\.TECH|B\.PHARMACY|B\.PHARM|B\.SC-AGRICULTURE|B\.SC-FORESTRY|B\.SC-HORTICULTURE|B\.SC-NURSING|B\.SC-CARDIAC CARE|B\.SC-AIRCRAFT MAINTENANCE|BMLT|BOT|BRIT|BPT|BPA|BVA|BHM|BHMCT)\b/.test(
      full
    )
  ) {
    return 4;
  }

  // 2-Year Postgraduate, Pharmacy Diploma & Education Programmes
  if (
    /^(MCA|MBA|M\.TECH|M\.SC|M\.COM|M\.PHARMACY|M\.PHARM|MA|MSW|LLM|MPA|MVA|MPT|MRIT|B\.ED|D\.EL\.ED|BPED|B\.P\.ED|MPES|D\.PHARMACY|D\.PHARM)\b/.test(
      prog
    ) ||
    /^(MCA|MBA|M\.TECH|M\.SC|M\.COM|M\.PHARM|MA-|MSW|LLM|MPA-|MVA-|MPT|MRIT|B\.ED|D\.EL\.ED|BPED|MPES|D\.PHARM)/.test(
      full
    )
  ) {
    return 2;
  }

  // 3-Year Undergraduate & Engineering Diploma Programmes
  if (
    /^(BCA|BBA|B\.COM|B\.SC|BA|LLB|BJMC|BPES|DIPLOMA)\b/.test(prog) ||
    /^(BCA|BBA|B\.COM|B\.SC|BA|LLB|BJMC|BPES|DIPLOMA)/.test(full)
  ) {
    return 3;
  }

  // Department-based sensible fallback
  if (['PHARM', 'AGRI', 'PHYSIO'].includes(dept) && full.startsWith('B')) {
    return 4;
  }
  if (full.startsWith('M.') || full.startsWith('MA-') || full.startsWith('MBA')) {
    return 2;
  }
  return 3;
}

export function parseNoteTerm(semesterLabel) {
  const normalized = String(semesterLabel || 'ALL')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');

  if (!normalized || normalized === 'ALL') {
    return {
      normalized: 'ALL',
      isAllYears: true,
      noteYear: null,
      noteSem: null,
    };
  }

  const semMatch = normalized.match(/^(\d+)\s*SEM\b/i);
  if (semMatch) {
    const noteSem = parseInt(semMatch[1], 10);
    return {
      normalized,
      isAllYears: false,
      noteYear: noteSem >= 1 ? Math.ceil(noteSem / 2) : null,
      noteSem: noteSem >= 1 ? noteSem : null,
    };
  }

  const yearMatch = normalized.match(/^(\d+)\s*YEAR\b/i);
  if (yearMatch) {
    const noteYear = parseInt(yearMatch[1], 10);
    return {
      normalized,
      isAllYears: false,
      noteYear: noteYear >= 1 ? noteYear : null,
      noteSem: null,
    };
  }

  return {
    normalized,
    isAllYears: false,
    noteYear: null,
    noteSem: null,
  };
}

export function doesNoteMatchStudent(note, studentCourseInfo, studentDeptCode) {
  const noteDept = String(note.department_code || '').toUpperCase();
  const noteCourse = String(note.course_filter || 'ALL').trim().toUpperCase();
  const noteSem = String(note.semester || 'ALL').trim().toUpperCase();

  // University-wide general notes (e.g. Academic Handbook)
  if (noteDept === 'GEN' && noteCourse === 'ALL' && noteSem === 'ALL') {
    return true;
  }

  if (studentDeptCode && noteDept !== studentDeptCode) {
    return false;
  }

  // Program / course match: e.g. BCA student must NOT see B.TECH notes
  const courseMatches =
    noteCourse === 'ALL' ||
    !studentCourseInfo.program ||
    noteCourse === studentCourseInfo.program ||
    noteCourse === studentCourseInfo.branch ||
    studentCourseInfo.branch.startsWith(`${noteCourse}-`);

  if (!courseMatches) {
    return false;
  }

  // Allow all years & semesters up to the student's full course duration
  const term = parseNoteTerm(noteSem);
  if (term.isAllYears) {
    return true;
  }

  const maxAllowedYear = Math.max(
    studentCourseInfo.durationYears ||
      getCourseDurationYears(
        studentCourseInfo.program,
        studentCourseInfo.branch,
        studentDeptCode
      ),
    studentCourseInfo.currentYear || 1
  );

  if (term.noteYear !== null) {
    return term.noteYear >= 1 && term.noteYear <= maxAllowedYear;
  }

  if (studentCourseInfo.semester && term.normalized === studentCourseInfo.semester) {
    return true;
  }
  if (studentCourseInfo.year && term.normalized === studentCourseInfo.year) {
    return true;
  }

  return false;
}

const DEPARTMENT_TO_FACULTY = {
  COMM: 'Faculty of Management and Commerce',
  MGMT: 'Faculty of Management and Commerce',
  CA: 'Faculty of Computer Science and System Studies',
  LAW: 'Faculty of Legal Studies',
  EDU: 'Faculty of Education & Psychology',
  PSY: 'Faculty of Education & Psychology',
  PHYSED: 'Faculty of Education & Psychology',
  CHEM: 'Faculty of Engineering and Technology',
  CIVIL: 'Faculty of Engineering and Technology',
  CSE: 'Faculty of Engineering and Technology',
  ECE: 'Faculty of Engineering and Technology',
  EE: 'Faculty of Engineering and Technology',
  MECH: 'Faculty of Engineering and Technology',
  MINING: 'Faculty of Engineering and Technology',
  CHEM_SCI: 'Faculty of Science & Technology',
  LIFE_SCI: 'Faculty of Science & Technology',
  MATHS: 'Faculty of Science & Technology',
  PHYSICS: 'Faculty of Science & Technology',
  SCI: 'Faculty of Science & Technology',
  ECON: 'Faculty of Humanities, Social Science & Fine Arts',
  GEOG: 'Faculty of Humanities, Social Science & Fine Arts',
  HIST: 'Faculty of Humanities, Social Science & Fine Arts',
  HUM: 'Faculty of Humanities, Social Science & Fine Arts',
  POLSCI: 'Faculty of Humanities, Social Science & Fine Arts',
  SOC: 'Faculty of Humanities, Social Science & Fine Arts',
  AGRI: 'Faculty of Agriculture & Veterinary Sciences',
  PARAMED: 'Faculty of Paramedical and Health Science',
  PHYSIO: 'Faculty of Paramedical and Health Science',
  PHARM: 'Faculty of Pharmaceutical Sciences',
  ASTRO: 'Faculty of Alternative Therapy',
  YOGA: 'Faculty of Alternative Therapy',
};

export function getFacultyNameByDepartmentCode(departmentCode) {
  const code = String(departmentCode || '').trim().toUpperCase();
  return DEPARTMENT_TO_FACULTY[code] || 'Mewar University Academic Studies';
}
