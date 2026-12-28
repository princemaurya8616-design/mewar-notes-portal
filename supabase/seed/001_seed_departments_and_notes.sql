-- ============================================================================
-- Mewar University Notes Portal — Seed Departments & Starter Academic Notes
-- ============================================================================

INSERT INTO public.departments (code, name, description)
VALUES
  ('CSE', 'Computer Science & Information Technology', 'B.Tech CSE/AI&ML/AI&DS/IT, BCA, MCA, B.Sc/M.Sc CS & IT, Diploma CSE'),
  ('PHARM', 'Faculty of Pharmaceutical Sciences', 'B.Pharmacy & M.Pharmacy (Pharmaceutics, Quality Assurance)'),
  ('MGMT', 'Faculty of Management & Commerce', 'BBA, MBA, BBA-MBA, B.Com, M.Com, BHM, BHMCT'),
  ('LAW', 'Faculty of Legal Studies', 'BA-LLB, BBA-LLB, LLB, LLM'),
  ('AGRI', 'Faculty of Agriculture & Veterinary Sciences', 'B.Sc Agriculture, Horticulture, Forestry, M.Sc Agronomy & Soil Science'),
  ('CIVIL', 'Civil Engineering', 'B.Tech, M.Tech & Diploma in Civil, Structural & Transportation Engineering'),
  ('EE', 'Electrical & Electronics Engineering', 'B.Tech, M.Tech & Diploma in Electrical, ECE, EEE & VLSI'),
  ('MECH', 'Mechanical Engineering', 'B.Tech, M.Tech & Diploma in Mechanical, Thermal & Manufacturing'),
  ('MINING', 'Mining Engineering', 'B.Tech, M.Tech & Diploma in Mining Engineering'),
  ('CHEM', 'Chemical & Petrochemical Engineering', 'B.Tech, M.Tech & Diploma in Chemical, Polymer & Cement Engineering'),
  ('ENG', 'General Engineering & Sciences', 'Common Engineering & Applied Foundations'),
  ('SCI', 'Faculty of Basic & Applied Sciences', 'B.Sc & M.Sc Physics, Chemistry, Biotechnology, Microbiology, Zoology, Botany'),
  ('NURS', 'Faculty of Nursing & Allied Health', 'B.Sc Nursing & Allied Health Sciences'),
  ('ARTS', 'Faculty of Humanities, Social Sciences & Media', 'BA, MA, BJMC & Yoga Studies'),
  ('FINEARTS', 'Faculty of Performing & Visual Arts', 'BPA, BVA, MPA & MVA'),
  ('PHYSED', 'Physical Education & Sports', 'B.P.Ed & B.P.E.S'),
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
    'CSE',
    'Pointers, arrays, recursion, structures, and memory allocation patterns for first-semester computing students.',
    E'## C Programming Core Concepts\n\n- Storage classes (`auto`, `static`, `extern`, `register`)\n- Pointer arithmetic and dynamic allocation (`malloc`, `calloc`, `free`)\n- File I/O modes and error handling.',
    NULL,
    'Department of CSE Academic Desk',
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
    'MGMT',
    'Double-entry bookkeeping, trial balance, bank reconciliation statements, and Ind-AS overview.',
    E'## Financial Accounting Essentials\n\n- Accounting equation: $\\text{Assets} = \\text{Liabilities} + \\text{Equity}$\n- Depreciation methods: Straight-Line vs Written Down Value\n- Final accounts with adjustments.',
    NULL,
    'Faculty of Management & Commerce',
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
