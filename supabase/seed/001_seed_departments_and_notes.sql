-- ============================================================================
-- Mewar University Notes Portal — Seed Departments & Starter Academic Notes
-- Aligned with https://www.mewaruniversity.org/pages/Faculty_Departments_Programmes.aspx
-- ============================================================================

INSERT INTO public.departments (code, name, description)
VALUES
  ('COMM', 'Dept. of Commerce', 'B. Com (3 yrs.), M.Com (2 yrs.), Ph.D. (Commerce)'),
  ('MGMT', 'Dept. of Management', 'BBA (3 yrs.), BBA-MBA (4 yrs.), MBA (2 yrs.), Ph.D. (Management)'),
  ('CA', 'Dept. of Computer Application', 'BCA (3 yrs.), BCA-MCA (5 yrs.), MCA (2 yrs.), PGDCA (1 yrs.), Ph.D. (CSSS)'),
  ('LAW', 'Dept. of Law', 'BA-LLB (5 yrs.), BBA-LLB (5 yrs.), LLB (3 yrs.), LLM (2 yrs.), Ph.D. (Law)'),
  ('EDU', 'Dept. of Education', 'D.El.Ed. (2 yrs.), B.Ed. (2 yrs.), MA (Education) (2 yrs.), Ph.D. (Education)'),
  ('PSY', 'Dept. of Psychology', 'MA (Psychology) (2 yrs.), Ph.D. (Psychology)'),
  ('PHYSED', 'Dept. of Physical Education', 'B.P.Ed. (2 yrs.), BPES (3 yrs.), MPES (2 yrs.), Ph.D. (Physical Education)'),
  ('CHEM', 'Dept. of Chemical Engineering', 'B.Tech. (Chemical Eng.) (4 yrs.), B.Tech. (Petrochemical) (4 yrs.), M.Tech. (Cement & Ceramics) (2 yrs.), M.Tech. (EVS & Engineering) (2 yrs.), Ph.D. (Chemical)'),
  ('CIVIL', 'Dept. of Civil Engineering', 'Diploma (Civil) (3 yrs.), B.Tech. (Civil) (4 yrs.), M.Tech. (CTM) (2 yrs.), M.Tech. (Environmental Engineering) (2 yrs.), M.Tech. (Structural) (2 yrs.), M.Tech. (Transportation) (2 yrs.), Ph.D. (Civil)'),
  ('CSE', 'Dept. of Computer Science and Engineering', 'Diploma (CSE) (3 yrs.), B.Tech. (CSE) (4 yrs.), M.Tech. (CSE) (2 yrs.), M.Tech. (Data Science) (2 yrs.), Ph.D. (CSE)'),
  ('ECE', 'Dept. of Electronics and Communication Engineering', 'B.Tech. (ECE) (4 yrs.), M.Tech. (Dig. Comm.) (2 yrs.), M.Tech. (VLSI) (2 yrs.), Ph.D. (ECE)'),
  ('EE', 'Dept. of Electrical Engineering', 'Diploma (EE) (3 yrs.), B.Tech. (EE) (4 yrs.), B.Tech. (EEE) (4 yrs.), M.Tech. (PED) (2 yrs.), M.Tech. (Power System) (2 yrs.), M.Tech. (Renewable Energy) (2 yrs.), Ph.D. (EE)'),
  ('MECH', 'Dept. of Mechanical Engineering', 'Diploma (Mechanical) (3 yrs.), B.Tech. (Mechanical) (4 yrs.), M.Tech. (Manufacturing) (2 yrs.), M.Tech. (Production Engineering) (2 yrs.), M.Tech. (Thermal) (2 yrs.), Ph.D. (Mechanical)'),
  ('MINING', 'Dept. of Mining Engineering', 'Diploma (Mining) (3 yrs.), B.Tech. (Mining) (4 yrs.)'),
  ('CHEM_SCI', 'Dept. of Chemistry', 'B.Sc. (Chemistry) (3 yrs.), M.Sc. (Industrial Chemistry) (2 yrs.), M.Sc. (Organic Chemistry) (2 yrs.), M.Sc. (Analytical Chemistry) (2 yrs.), Ph.D. (Chemistry)'),
  ('LIFE_SCI', 'Dept. of Life Science', 'B.Sc. (BCZ) (3 yrs.), B.Sc. (Bio-Tech) (3 yrs.), B.Sc. (Microbiology) (3 yrs.), M.Sc. (Biochemistry) (2 yrs.), M.Sc. (Bio-Tech) (2 yrs.), M.Sc. (Botany) (2 yrs.), M.Sc. (EVS) (2 yrs.), M.Sc. (Microbiology) (2 yrs.), M.Sc. (Zoology) (2 yrs.), Ph.D. (Biochemistry), Ph.D. (Bio-Tech), Ph.D. (Botany), Ph.D. (EVS), Ph.D. (Microbiology), Ph.D. (Zoology)'),
  ('MATHS', 'Dept. of Maths', 'M.Sc. (Maths) (2 yrs.), Ph.D. (Maths)'),
  ('PHYSICS', 'Dept. of Physics', 'M.Sc. (Physics) (2 yrs.), Ph.D. (Physics)'),
  ('SCI', 'General Science & Aviation', 'B.Sc. (General PCM) (3 yrs.), B.Sc. (Aircraft Maintenance) (4 yrs.)'),
  ('ECON', 'Dept. of Economics', 'MA (Economics) (2 yrs.), Ph.D. (Economics)'),
  ('GEOG', 'Dept. of Geography', 'MA (Geography) (2 yrs.), Ph.D. (Geography)'),
  ('HIST', 'Dept. of History', 'MA (History) (2 yrs.), Ph.D. (History)'),
  ('HUM', 'Dept. of Humanities', 'BA (3 yrs.), BPA (4 yrs.), BVA (4 yrs.), MA (English) (2 yrs.), MA (Hindi) (2 yrs.), MPA (2 yrs.), MVA (2 yrs.), Certificate (Dance, Flute, Guitar, Painting, Sculpture, Singing, Vocal Music) (6 Months), Ph.D. (English), Ph.D. (Fine Arts), Ph.D. (Hindi)'),
  ('POLSCI', 'Dept. of Political Science', 'MA (Political Science) (2 yrs.), Ph.D. (Political Science)'),
  ('SOC', 'Dept. of Sociology', 'MA (Sociology) (2 yrs.), MSW (2 yrs.), Ph.D. (Social Work), Ph.D. (Sociology)'),
  ('AGRI', 'Dept. of Agriculture', 'B.Sc. (Agriculture) (4 yrs.), M.Sc. (Agronomy) (2 yrs.), Ph.D. (Agriculture)'),
  ('PARAMED', 'Dept. of Paramedical', 'B.Sc. (Cardiac Care) (4 yrs.), BMLT (4 yrs.), BOT (4 yrs.), BRIT (4 yrs.), MRIT (2 yrs.), M.Sc. (MLT) (2 yrs.), Ph.D. (MLT)'),
  ('PHYSIO', 'Dept. of Physiotherapy', 'BPT (4.5 yrs.), MPT (2 yrs.), Ph.D. (Physiotherapy)'),
  ('PHARM', 'Dept. of Pharmacy', 'D. Pharmacy (2 yrs.), B. Pharmacy (4 yrs.), B. Pharmacy (Practice) (2 yrs.), M. Pharma (Pharmaceutics) (2 yrs.), M. Pharma (Quality Assurance) (2 yrs.), Ph.D. (Pharmacy)'),
  ('ASTRO', 'Dept. of Astrology', 'BA (Astrology) (3 yrs.), MA (Astrology) (2 yrs.), MA (Vastu Shastra) (2 yrs.), Certificate (Astrology) (6 Months), Ph.D. (Astrology)'),
  ('YOGA', 'Dept. of Yoga', 'BA (Yoga) (3 yrs.), MA (Yoga) (2 yrs.), PGD (Yoga) (1 yrs.), Certificate (Yoga) (6 Months), Ph.D. (Yoga)'),
  ('GEN', 'General University Studies', 'Cross-disciplinary & Foundation Courses')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description;

-- Starter Academic Notes (published across key departments)
INSERT INTO public.academic_notes (
  id, title, subject_name, unit_label, course_filter, semester, department_code,
  summary, content_markdown, resource_url, uploaded_by_name, is_published
)
VALUES
  (
    '11111111-1111-4111-8111-111111111001',
    'Data Structures & Algorithms — Trees, Graphs & Traversals',
    'Data Structures & Algorithms',
    'Unit 3 & 4',
    'B.TECH',
    '3 SEM',
    'CSE',
    'Complete lecture notes covering Binary Search Trees, AVL rotations, BFS/DFS graph traversals, and Dijkstra shortest path with complexity analysis.',
    E'## Trees & Graph Algorithms\n\n- **BST Operations**: Search, Insert, Delete in $O(h)$.\n- **AVL Rotations**: LL, RR, LR, RL balancing rules.\n- **Graph Traversals**: BFS uses a Queue ($O(V+E)$), DFS uses Stack/Recursion ($O(V+E)$).',
    NULL,
    'Department of CSE Academic Desk',
    TRUE
  ),
  (
    '11111111-1111-4111-8111-111111111002',
    'Programming in C & Problem Solving Fundamentals',
    'Programming for Problem Solving',
    'Unit 1 & 2',
    'BCA',
    '1 SEM',
    'CA',
    'Pointers, arrays, recursion, structures, and memory allocation patterns for first-semester computing students.',
    E'## C Programming Core Concepts\n\n- Storage classes (`auto`, `static`, `extern`, `register`)\n- Pointer arithmetic and dynamic allocation (`malloc`, `calloc`, `free`)\n- File I/O modes and error handling.',
    NULL,
    'Dept. of Computer Application Academic Desk',
    TRUE
  ),
  (
    '11111111-1111-4111-8111-111111111003',
    'Pharmaceutics I — Dosage Forms & Prescription Handling',
    'Pharmaceutics-I',
    'Unit 1',
    'B.PHARMACY',
    '1 SEM',
    'PHARM',
    'Introduction to Indian Pharmacopoeia, posology calculations, powders, monophasic and biphasic liquid dosage forms.',
    E'## Pharmaceutics I Overview\n\n- **Pharmacopoeia Standards**: IP, BP, USP monographs.\n- **Posology**: Young''s rule, Clark''s rule, Dilling''s rule.\n- **Suspensions & Emulsions**: Flocculated vs deflocculated systems.',
    NULL,
    'Faculty of Pharmaceutical Sciences',
    TRUE
  ),
  (
    '11111111-1111-4111-8111-111111111004',
    'Pharmacology & Medicinal Chemistry Quick Reference',
    'Pharmacology-II',
    'Unit 2 & 3',
    'B.PHARMACY',
    '5 SEM',
    'PHARM',
    'Cardiovascular drugs, diuretics, antihypertensives, and mechanism-of-action summary charts for semester exam preparation.',
    E'## Cardiovascular Pharmacology\n\n- **ACE Inhibitors**: Enalapril, Ramipril — block conversion of Angiotensin I to II.\n- **Beta Blockers**: Propranolol, Atenolol, Metoprolol.\n- **Loop Diuretics**: Furosemide acting on thick ascending limb.',
    NULL,
    'Faculty of Pharmaceutical Sciences',
    TRUE
  ),
  (
    '11111111-1111-4111-8111-111111111005',
    'Financial Accounting & Corporate Reporting Standards',
    'Financial Accounting',
    'Unit 1–3',
    'B.COM',
    '1 SEM',
    'COMM',
    'Double-entry bookkeeping, trial balance, bank reconciliation statements, and Ind-AS overview.',
    E'## Financial Accounting Essentials\n\n- Accounting equation: $\\text{Assets} = \\text{Liabilities} + \\text{Equity}$\n- Depreciation methods: Straight-Line vs Written Down Value\n- Final accounts with adjustments.',
    NULL,
    'Dept. of Commerce',
    TRUE
  ),
  (
    '11111111-1111-4111-8111-111111111006',
    'Constitutional Law I — Fundamental Rights & Writ Jurisdiction',
    'Constitutional Law-I',
    'Unit 2',
    'BA-LLB',
    '3 SEM',
    'LAW',
    'Detailed case briefs on Articles 12–35, basic structure doctrine, and writs under Articles 32 & 226.',
    E'## Constitutional Law Notes\n\n- **Article 14**: Reasonable classification & arbitrariness test (*E.P. Royappa*, *Maneka Gandhi*).\n- **Article 21**: Procedure established by law vs Due process.\n- **Five Writs**: Habeas Corpus, Mandamus, Prohibition, Certiorari, Quo Warranto.',
    NULL,
    'Faculty of Legal Studies',
    TRUE
  ),
  (
    '11111111-1111-4111-8111-111111111007',
    'Principles of Agronomy & Soil Fertility Management',
    'Fundamentals of Agronomy',
    'Unit 1 & 2',
    'B.SC-AGRICULTURE',
    '1 SEM',
    'AGRI',
    'Tillage systems, crop geometry, essential plant nutrients, and integrated nutrient management in semi-arid Rajasthan.',
    E'## Agronomy Notes\n\n- Macro & micro nutrients (NPK, Ca, Mg, S, Zn, Fe, B)\n- Kharif vs Rabi cropping calendars\n- Soil moisture conservation practices.',
    NULL,
    'Faculty of Agriculture',
    TRUE
  ),
  (
    '11111111-1111-4111-8111-111111111008',
    'Academic Integrity & Examination Guidelines (All Departments)',
    'University Handbook',
    'General',
    'ALL',
    'ALL',
    'GEN',
    'University-wide academic calendar guidelines, attendance policy, and digital library access instructions for all enrolled students.',
    E'## Mewar University Student Guidelines\n\n- Minimum 75% attendance required per semester.\n- Always verify your MUR ID and Roll No. on exam schedules.\n- Contact your department HOD for syllabus updates or missing notes.',
    NULL,
    'Office of Academic Affairs',
    TRUE
  )
ON CONFLICT (id) DO NOTHING;
