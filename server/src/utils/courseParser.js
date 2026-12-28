/**
 * Shared course, semester, year, and department parsing utilities.
 */

export function deriveDepartmentCode(course) {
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
    'B.SC-BIO-TECHNOLOGY',
    'B.SC-COMPUTER SCIENCE',
    'B.SC-INFORMATION TECHNOLOGY',
    'B.SC-NURSING',
    'PG DIPLOMA',
  ];

  let program = beforeSem.split('-')[0].trim();
  for (const multi of knownMultiPrograms) {
    if (beforeSem.startsWith(multi)) {
      program = multi;
      break;
    }
  }

  return {
    raw,
    program,
    branch: beforeSem,
    semester,
    year,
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

  // Year / Semester match: e.g. BCA 1 SEM (1 YEAR) student must NOT see 3 SEM / 2 YEAR notes
  if (noteSem === 'ALL' || !noteSem) {
    return true;
  }

  const normalizedNoteSem = noteSem.replace(/\s+/g, ' ').trim();
  if (studentCourseInfo.semester && normalizedNoteSem === studentCourseInfo.semester) {
    return true;
  }
  if (studentCourseInfo.year && normalizedNoteSem === studentCourseInfo.year) {
    return true;
  }

  return false;
}
