/**
 * Demo Data Manager for BCA (Dept. of Computer Application - CA)
 * Usage:
 *   node server/src/scripts/manageDemoBca.js --seed
 *   node server/src/scripts/manageDemoBca.js --cleanup
 */

const BASE_URL = process.env.API_BASE_URL || 'http://localhost:3000/api';
const CHIEF_LOGIN_ID = process.env.CHIEF_ADMIN_LOGIN_ID || 'ASHOKKUMARGADIYA301126';
const CHIEF_PASSWORD = process.env.CHIEF_ADMIN_PASSWORD || 'ASHOKKUMARGADIYA301126';
const DEMO_TEACHER_PASSWORD = process.env.DEMO_TEACHER_PASSWORD || 'DemoBca@1234';

const DEMO_TEACHERS = [
  {
    loginId: 'DEMO_BCA_T1',
    displayName: 'Prof. Rajesh Sharma (Demo)',
    subject: 'Programming in C & Data Structures',
    notes: [
      {
        title: 'Unit 1: C Fundamentals, Data Types, Operators & Control Flow',
        unitLabel: 'Unit 1',
        semester: '1 SEM',
        summary: 'Variables, storage classes, branching, loops, and structured problem solving in C.',
        contentMarkdown:
          '## Unit 1: C Programming Basics\n\n- **Structure of a C Program**: Preprocessor directives, `main()`, declarations, statements.\n- **Data Types & Modifiers**: `int`, `float`, `double`, `char`, `signed`/`unsigned`, `sizeof()`.\n- **Control Structures**: `if-else`, `switch-case`, `for`, `while`, `do-while`, `break` & `continue`.\n- **Storage Classes**: `auto`, `register`, `static`, `extern`.',
      },
      {
        title: 'Unit 3: Pointers, Dynamic Memory Allocation & Structures',
        unitLabel: 'Unit 3',
        semester: '1 SEM',
        summary: 'Pointer arithmetic, call-by-reference, malloc/calloc/realloc/free, and nested structs.',
        contentMarkdown:
          '## Unit 3: Pointers & Dynamic Memory\n\n- **Pointer Basics**: Address-of (`&`), dereference (`*`), null pointers, pointer arithmetic.\n- **Dynamic Memory**: `malloc()`, `calloc()`, `realloc()`, `free()` from `<stdlib.h>`.\n- **Structures & Unions**: Memory layout differences, array of structures, self-referential structures.',
      },
      {
        title: 'Unit 1: Asymptotic Complexity, Arrays & Sparse Matrices',
        unitLabel: 'Unit 1',
        semester: '2 SEM',
        summary: 'Time/space complexity (Big-O, Omega, Theta), 1D/2D array representation, and sparse matrix triplets.',
        contentMarkdown:
          '## Unit 1: Algorithm Analysis & Arrays\n\n- **Asymptotic Notations**: Big-O (upper bound), Big-Omega (lower bound), Big-Theta (tight bound).\n- **Array Addressing**: Row-major and column-major address formulas.\n- **Sparse Matrices**: Triplet representation `(row, col, value)` and fast transpose.',
      },
      {
        title: 'Unit 2: Singly, Doubly & Circular Linked Lists',
        unitLabel: 'Unit 2',
        semester: '2 SEM',
        summary: 'Dynamic node allocation, insertion, deletion, reversal, and polynomial addition using linked lists.',
        contentMarkdown:
          '## Unit 2: Linked Lists\n\n- **Singly Linked List**: Insertion at head/tail/position, deletion, traversal in $O(n)$.\n- **Doubly Linked List**: Bidirectional traversal with `prev` and `next` pointers.\n- **Circular Linked List**: Round-robin scheduling and Josephus problem applications.',
      },
      {
        title: 'Unit 3: Stacks, Queues & Expression Conversion',
        unitLabel: 'Unit 3',
        semester: '2 SEM',
        summary: 'LIFO/FIFO ADTs, infix-to-postfix conversion, postfix evaluation, circular & priority queues.',
        contentMarkdown:
          '## Unit 3: Stacks & Queues\n\n- **Stack Operations**: `push()`, `pop()`, `peek()` using arrays and linked lists.\n- **Applications**: Infix to Postfix conversion, balanced parentheses, recursion call stack.\n- **Queue Variants**: Linear Queue, Circular Queue (`(rear + 1) % size`), Deque, Priority Queue.',
      },
      {
        title: 'Unit 4: Binary Search Trees, AVL Balancing & Graph Traversals',
        unitLabel: 'Unit 4',
        semester: '2 YEAR',
        summary: 'Inorder/preorder/postorder traversals, BST insert/delete, LL/RR/LR/RL rotations, BFS & DFS.',
        contentMarkdown:
          '## Unit 4: Trees & Graphs\n\n- **Tree Traversals**: Inorder (sorted for BST), Preorder, Postorder, Level-order.\n- **AVL Rotations**: Maintaining balance factor in `{-1, 0, +1}`.\n- **Graph Algorithms**: Adjacency list vs matrix, BFS (Queue), DFS (Stack), Dijkstra shortest path.',
      },
      {
        title: 'Unit 1 & 3: Sorting, Searching & Divide-and-Conquer Algorithms',
        unitLabel: 'Unit 1 & 3',
        semester: '3 YEAR',
        summary: 'Binary search, Quick Sort, Merge Sort, Heap Sort, and recurrence relations (Master Theorem).',
        contentMarkdown:
          '## Unit 1 & 3: Algorithm Design\n\n- **Divide & Conquer**: Merge Sort ($O(n \\log n)$ stable), Quick Sort (pivot partitioning).\n- **Heap Sort**: Max-heapify and in-place sorting.\n- **Hashing**: Division method, chaining, linear & quadratic probing.',
      },
      {
        title: 'Unit 2 & 4: Dynamic Programming & Greedy Optimization',
        unitLabel: 'Unit 2 & 4',
        semester: '4 YEAR',
        summary: '0/1 Knapsack, Longest Common Subsequence, Matrix Chain Multiplication, and Kruskal/Prim MST.',
        contentMarkdown:
          '## Unit 2 & 4: Advanced Algorithms\n\n- **Greedy Strategy**: Fractional Knapsack, Huffman Coding, Prim’s & Kruskal’s Minimum Spanning Tree.\n- **Dynamic Programming**: Memoization vs tabulation, 0/1 Knapsack, LCS, Floyd-Warshall.',
      },
    ],
  },
  {
    loginId: 'DEMO_BCA_T2',
    displayName: 'Dr. Priya Verma (Demo)',
    subject: 'Database Management Systems (DBMS)',
    notes: [
      {
        title: 'Unit 1: DBMS Architecture, Data Models & Three-Schema Abstraction',
        unitLabel: 'Unit 1',
        semester: '1 SEM',
        summary: 'File system vs DBMS, physical/logical data independence, DBA roles, and relational vs hierarchical models.',
        contentMarkdown:
          '## Unit 1: Introduction to DBMS\n\n- **Three-Level Architecture**: External (View), Conceptual (Logical), Internal (Physical).\n- **Data Independence**: Logical vs Physical independence.\n- **Database Languages**: DDL, DML, DCL, TCL.',
      },
      {
        title: 'Unit 3: ER & Enhanced ER (EER) Modeling to Relational Tables',
        unitLabel: 'Unit 3',
        semester: '1 SEM',
        summary: 'Entities, weak entities, cardinality ratios, generalization/specialization, and ER-to-table mapping.',
        contentMarkdown:
          '## Unit 3: ER Modeling\n\n- **Entity & Attributes**: Simple, composite, derived, multivalued attributes.\n- **Relationships**: 1:1, 1:N, M:N cardinality and participation constraints.\n- **Keys**: Super key, Candidate key, Primary key, Foreign key.',
      },
      {
        title: 'Unit 1: Relational Algebra, Tuple Calculus & Integrity Constraints',
        unitLabel: 'Unit 1',
        semester: '2 SEM',
        summary: 'Select, Project, Union, Set Difference, Cartesian Product, Natural Join, and Codd’s 12 Rules.',
        contentMarkdown:
          '## Unit 1: Relational Model & Algebra\n\n- **Unary Operators**: Selection ($\\sigma$) and Projection ($\\pi$).\n- **Join Operations**: Theta join, Equi-join, Natural join, Outer joins.\n- **Integrity Constraints**: Domain, Entity, and Referential integrity.',
      },
      {
        title: 'Unit 2: Structured Query Language (SQL) — Joins, Subqueries & Views',
        unitLabel: 'Unit 2',
        semester: '2 SEM',
        summary: 'Practical SQL queries using GROUP BY, HAVING, aggregate functions, nested queries, and indexes.',
        contentMarkdown:
          '## Unit 2: SQL Mastery\n\n- **DML Queries**: `SELECT`, `DISTINCT`, `ORDER BY`, `GROUP BY`, `HAVING`.\n- **Joins**: `INNER JOIN`, `LEFT JOIN`, `RIGHT JOIN`, `SELF JOIN`.\n- **Views & Indexes**: Virtual tables vs B-Tree indexes for query speedup.',
      },
      {
        title: 'Unit 3: Functional Dependencies & Normalization (1NF to BCNF)',
        unitLabel: 'Unit 3',
        semester: '2 SEM',
        summary: 'Armstrong’s axioms, closure of attributes, canonical cover, 1NF, 2NF, 3NF, and BCNF decomposition.',
        contentMarkdown:
          '## Unit 3: Database Normalization\n\n- **Anomalies**: Insertion, update, and deletion anomalies.\n- **Normal Forms**: 1NF (atomic values), 2NF (no partial dependency), 3NF (no transitive dependency), BCNF.\n- **Lossless Join & Dependency Preservation** properties.',
      },
      {
        title: 'Unit 4: Transaction Management, ACID, Concurrency & Recovery',
        unitLabel: 'Unit 4',
        semester: '2 YEAR',
        summary: 'Serializability, Two-Phase Locking (2PL), Deadlock prevention, and Write-Ahead Logging (WAL).',
        contentMarkdown:
          '## Unit 4: Transactions & Concurrency\n\n- **ACID Properties**: Atomicity, Consistency, Isolation, Durability.\n- **Concurrency Control**: Conflict serializability, Shared/Exclusive locks, Strict 2PL.\n- **Recovery**: Checkpoints, Undo/Redo log-based recovery.',
      },
      {
        title: 'Unit 1 & 3: PL/SQL Triggers, Stored Procedures & Query Optimization',
        unitLabel: 'Unit 1 & 3',
        semester: '3 YEAR',
        summary: 'Cursors, exception handling, triggers, cost-based query plans, and B+ Tree file indexing.',
        contentMarkdown:
          '## Unit 1 & 3: Advanced RDBMS\n\n- **PL/SQL Blocks**: Cursors (implicit/explicit), stored procedures, functions, `BEFORE`/`AFTER` triggers.\n- **Query Processing**: Parse tree, relational algebra equivalence, join cost estimation.',
      },
      {
        title: 'Unit 2 & 4: Distributed Databases, NoSQL & Data Warehousing',
        unitLabel: 'Unit 2 & 4',
        semester: '4 YEAR',
        summary: 'CAP theorem, horizontal sharding, replication, document/key-value stores, and OLAP star schemas.',
        contentMarkdown:
          '## Unit 2 & 4: Distributed & NoSQL Systems\n\n- **Distributed DB**: Fragmentation, replication, Two-Phase Commit (2PC).\n- **NoSQL Paradigms**: Document (MongoDB), Key-Value (Redis), Columnar, Graph DBs.\n- **Data Warehouse**: Star vs Snowflake schema, ETL pipelines.',
      },
    ],
  },
  {
    loginId: 'DEMO_BCA_T3',
    displayName: 'Prof. Amitabh Joshi (Demo)',
    subject: 'Operating Systems & Computer Networks',
    notes: [
      {
        title: 'Unit 1: OS Architecture, System Calls & Process Lifecycle',
        unitLabel: 'Unit 1',
        semester: '1 SEM',
        summary: 'Kernel modes, system calls, PCB structure, process states, and context switching.',
        contentMarkdown:
          '## Unit 1: OS Foundations\n\n- **OS Functions**: Process, memory, file, I/O, and security management.\n- **Process States**: New, Ready, Running, Waiting, Terminated.\n- **PCB (Process Control Block)**: PID, registers, scheduling info, open files.',
      },
      {
        title: 'Unit 3: CPU Scheduling Algorithms & Multithreading',
        unitLabel: 'Unit 3',
        semester: '1 SEM',
        summary: 'FCFS, SJF, SRTF, Round Robin, Priority scheduling, Gantt charts, and user vs kernel threads.',
        contentMarkdown:
          '## Unit 3: CPU Scheduling\n\n- **Metrics**: Turnaround time, Waiting time, Response time, Throughput.\n- **Algorithms**: Non-preemptive (FCFS, SJF) vs Preemptive (SRTF, Round Robin).\n- **Threads**: Shared code/data/files with private stack & registers.',
      },
      {
        title: 'Unit 1: Process Synchronization, Semaphores & Deadlock Handling',
        unitLabel: 'Unit 1',
        semester: '2 SEM',
        summary: 'Critical section problem, Peterson’s solution, mutex/semaphores, and Banker’s algorithm.',
        contentMarkdown:
          '## Unit 1: Synchronization & Deadlocks\n\n- **Critical Section**: Mutual exclusion, progress, bounded waiting.\n- **Classical Problems**: Producer-Consumer, Readers-Writers, Dining Philosophers.\n- **Deadlock**: Coffman conditions, Banker’s safety algorithm, detection & recovery.',
      },
      {
        title: 'Unit 2: Memory Management, Paging, Segmentation & Virtual Memory',
        unitLabel: 'Unit 2',
        semester: '2 SEM',
        summary: 'Contiguous allocation, TLB, page faults, FIFO/LRU/Optimal replacement, and thrashing.',
        contentMarkdown:
          '## Unit 2: Memory & Virtual Memory\n\n- **Paging**: Logical-to-physical translation, Page Table, TLB hit ratio.\n- **Page Replacement**: FIFO (Belady’s anomaly), Optimal, LRU.\n- **Working Set Model**: Preventing thrashing under high multiprogramming.',
      },
      {
        title: 'Unit 3: OSI & TCP/IP Reference Models & Physical Layer Media',
        unitLabel: 'Unit 3',
        semester: '2 SEM',
        summary: '7-layer OSI stack vs 4-layer TCP/IP, topologies, switching techniques, and transmission media.',
        contentMarkdown:
          '## Unit 3: Networking Models\n\n- **OSI 7 Layers**: Physical, Data Link, Network, Transport, Session, Presentation, Application.\n- **Switching**: Circuit switching vs Packet switching (datagram & virtual circuit).\n- **Topologies**: Star, Mesh, Bus, Ring, Hybrid.',
      },
      {
        title: 'Unit 4: Data Link Layer, IPv4 Subnetting & Routing Protocols',
        unitLabel: 'Unit 4',
        semester: '2 YEAR',
        summary: 'Framing, CRC error detection, CSMA/CD, CIDR subnetting, RIP, and OSPF routing.',
        contentMarkdown:
          '## Unit 4: Data Link & Network Layer\n\n- **Error Control**: Parity bit, Checksum, CRC; Stop-and-Wait & Sliding Window.\n- **IPv4 Addressing**: Classful vs CIDR subnet masks, NAT, ARP, ICMP.\n- **Routing**: Distance Vector (RIP) vs Link State (OSPF).',
      },
      {
        title: 'Unit 1 & 3: Transport Layer (TCP/UDP), Congestion & Disk Scheduling',
        unitLabel: 'Unit 1 & 3',
        semester: '3 YEAR',
        summary: 'TCP 3-way handshake, slow start, UDP datagrams, and FCFS/SSTF/SCAN/C-SCAN disk scheduling.',
        contentMarkdown:
          '## Unit 1 & 3: Transport & Storage\n\n- **TCP vs UDP**: Connection-oriented flow/congestion control vs lightweight datagrams.\n- **Disk Scheduling**: Seek time optimization via SSTF, SCAN, LOOK, C-SCAN.\n- **File Systems**: Contiguous, linked, and indexed (inode) allocation.',
      },
      {
        title: 'Unit 2 & 4: Network Security, TLS/SSL, Firewalls & Linux Administration',
        unitLabel: 'Unit 2 & 4',
        semester: '4 YEAR',
        summary: 'Symmetric/asymmetric cryptography, digital signatures, HTTPS handshake, and Linux permissions.',
        contentMarkdown:
          '## Unit 2 & 4: Security & Systems Admin\n\n- **Cryptography**: AES, RSA, SHA-256 hashing, PKI certificates.\n- **Protocols**: DNS, HTTP/HTTPS, SSH, SMTP, DHCP.\n- **Linux Shell**: File permissions (`chmod`), process monitoring, systemd services.',
      },
    ],
  },
  {
    loginId: 'DEMO_BCA_T4',
    displayName: 'Ms. Neha Rathore (Demo)',
    subject: 'Object-Oriented Programming with Java',
    notes: [
      {
        title: 'Unit 1: OOP Principles, JVM Architecture & Java Fundamentals',
        unitLabel: 'Unit 1',
        semester: '1 SEM',
        summary: 'Abstraction, encapsulation, inheritance, polymorphism, JDK/JRE/JVM bytecode execution.',
        contentMarkdown:
          '## Unit 1: Java & OOP Foundations\n\n- **Bytecode & JVM**: Write Once, Run Anywhere via classloader, bytecode verifier, JIT.\n- **Four Pillars**: Encapsulation, Inheritance, Polymorphism, Abstraction.\n- **Basics**: Primitive types, wrapper classes, autoboxing, `Scanner` I/O.',
      },
      {
        title: 'Unit 3: Classes, Constructors, Method Overloading & `this`/`static`',
        unitLabel: 'Unit 3',
        semester: '1 SEM',
        summary: 'Object lifecycle, constructor chaining, access modifiers, and static blocks/methods.',
        contentMarkdown:
          '## Unit 3: Classes & Objects\n\n- **Constructors**: Default, parameterized, copy constructor patterns, `this()` chaining.\n- **Access Control**: `private`, default, `protected`, `public`.\n- **Static Members**: Class-level variables, static blocks, utility methods.',
      },
      {
        title: 'Unit 1: Inheritance, Method Overriding, `super` & Dynamic Dispatch',
        unitLabel: 'Unit 1',
        semester: '2 SEM',
        summary: 'Single, multilevel, hierarchical inheritance, runtime polymorphism, and `final` keyword.',
        contentMarkdown:
          '## Unit 1: Inheritance & Polymorphism\n\n- **Types of Inheritance**: Single, Multilevel, Hierarchical (multiple via interfaces).\n- **Runtime Polymorphism**: Upcasting and dynamic method dispatch.\n- **Keywords**: `super`, `final` class/method/variable, `Object` class methods.',
      },
      {
        title: 'Unit 2: Abstract Classes, Interfaces, Packages & String Handling',
        unitLabel: 'Unit 2',
        semester: '2 SEM',
        summary: 'Default/static interface methods, functional interfaces, CLASSPATH packages, StringBuilder.',
        contentMarkdown:
          '## Unit 2: Interfaces & Packages\n\n- **Abstract vs Interface**: Partial abstraction vs 100% contract, multiple interface implementation.\n- **Strings**: String pool immutability vs `StringBuilder` / `StringBuffer`.\n- **Packages**: Organizing modular code and `import` resolution.',
      },
      {
        title: 'Unit 3: Exception Handling (`try-catch-finally`) & Custom Exceptions',
        unitLabel: 'Unit 3',
        semester: '2 SEM',
        summary: 'Checked vs unchecked exceptions, throw/throws, try-with-resources, and user-defined errors.',
        contentMarkdown:
          '## Unit 3: Java Exception Handling\n\n- **Hierarchy**: `Throwable` -> `Error` & `Exception` (`RuntimeException` vs Checked).\n- **Control Flow**: `try`, multi-`catch`, `finally`, `try-with-resources` (`AutoCloseable`).\n- **Custom Exceptions**: Extending `Exception` or `RuntimeException`.',
      },
      {
        title: 'Unit 4: Multithreading, Synchronization & Java Collections Framework',
        unitLabel: 'Unit 4',
        semester: '2 YEAR',
        summary: 'Thread lifecycle, Runnable, synchronized blocks, ArrayList, HashMap, HashSet, and Iterators.',
        contentMarkdown:
          '## Unit 4: Threads & Collections\n\n- **Multithreading**: `Thread` vs `Runnable`, `wait()`/`notify()`, thread pools.\n- **Collections**: `List` (`ArrayList`, `LinkedList`), `Set` (`HashSet`, `TreeSet`), `Map` (`HashMap`).\n- **Generics**: Type safety and `Comparable` vs `Comparator`.',
      },
      {
        title: 'Unit 1 & 3: JDBC Database Connectivity, File I/O & Streams API',
        unitLabel: 'Unit 1 & 3',
        semester: '3 YEAR',
        summary: 'PreparedStatement, ResultSet, Java NIO files, Lambda expressions, and Stream map/filter/reduce.',
        contentMarkdown:
          '## Unit 1 & 3: JDBC & Modern Java\n\n- **JDBC Steps**: DriverManager, Connection, `PreparedStatement` (SQL injection prevention), `ResultSet`.\n- **Streams & Lambdas**: Functional pipelines with `.filter()`, `.map()`, `.collect()`.',
      },
      {
        title: 'Unit 2 & 4: Servlets, JSP, Spring Boot REST APIs & Design Patterns',
        unitLabel: 'Unit 2 & 4',
        semester: '4 YEAR',
        summary: 'MVC architecture, HTTP request lifecycle, dependency injection, Singleton & Factory patterns.',
        contentMarkdown:
          '## Unit 2 & 4: Enterprise Java\n\n- **Web Layer**: Servlet lifecycle (`init`, `service`, `destroy`), session tracking.\n- **Spring Boot**: `@RestController`, Dependency Injection, JPA repositories.\n- **Design Patterns**: Singleton, Factory, Builder, Observer.',
      },
    ],
  },
  {
    loginId: 'DEMO_BCA_T5',
    displayName: 'Dr. Vikram Singhania (Demo)',
    subject: 'Web Technologies & Cloud Computing',
    notes: [
      {
        title: 'Unit 1: HTML5 Semantic Structure, Forms & Accessibility Standards',
        unitLabel: 'Unit 1',
        semester: '1 SEM',
        summary: 'DOM hierarchy, semantic tags, HTML5 validation attributes, tables, and ARIA best practices.',
        contentMarkdown:
          '## Unit 1: HTML5 Foundations\n\n- **Semantic Tags**: `<header>`, `<nav>`, `<main>`, `<article>`, `<section>`, `<footer>`.\n- **Forms**: Input types, `required`/`pattern` validation, GET vs POST.\n- **Accessibility**: Alt attributes, labels, keyboard focus order.',
      },
      {
        title: 'Unit 3: CSS3 Box Model, Flexbox, Grid & Responsive Design',
        unitLabel: 'Unit 3',
        semester: '1 SEM',
        summary: 'Selectors, specificity, box-sizing, Flexbox alignment, CSS Grid layouts, and media queries.',
        contentMarkdown:
          '## Unit 3: Modern CSS3\n\n- **Box Model**: Content, padding, border, margin, `box-sizing: border-box`.\n- **Layouts**: Flexbox (1D axis alignment) & CSS Grid (2D rows/columns).\n- **Responsive Web**: Mobile-first breakpoints and fluid units (`rem`, `%`, `clamp()`).',
      },
      {
        title: 'Unit 1: JavaScript ES6+, DOM Manipulation & Event Delegation',
        unitLabel: 'Unit 1',
        semester: '2 SEM',
        summary: 'let/const, closures, arrow functions, event bubbling, and interactive browser DOM updates.',
        contentMarkdown:
          '## Unit 1: JavaScript & DOM\n\n- **Core JS**: Hoisting, scope, closures, destructuring, spread/rest operators.\n- **DOM API**: `querySelector`, `addEventListener`, event bubbling & delegation.\n- **Storage**: `localStorage`, `sessionStorage`, and JSON serialization.',
      },
      {
        title: 'Unit 2: Asynchronous JavaScript — Promises, Async/Await & Fetch API',
        unitLabel: 'Unit 2',
        semester: '2 SEM',
        summary: 'Event loop, microtask queue, Promise chaining, error handling, and consuming JSON REST APIs.',
        contentMarkdown:
          '## Unit 2: Async JavaScript\n\n- **Event Loop**: Call stack, Web APIs, callback queue vs microtask queue.\n- **Promises**: Pending/Fulfilled/Rejected, `Promise.all()`, `async`/`await` with `try/catch`.\n- **Fetch API**: HTTP status codes, headers, CORS basics.',
      },
      {
        title: 'Unit 3: React Components, State, Hooks & Client-Side Routing',
        unitLabel: 'Unit 3',
        semester: '2 SEM',
        summary: 'JSX, props vs state, useState/useEffect lifecycle, forms, and Single Page Application routing.',
        contentMarkdown:
          '## Unit 3: Frontend Frameworks (React)\n\n- **Component Model**: Reusable UI functions, unidirectional data flow via props.\n- **Hooks**: `useState`, `useEffect` cleanup, `useMemo`, `useContext`.\n- **Routing**: Dynamic routes, protected routes, URL parameters.',
      },
      {
        title: 'Unit 4: Node.js, Express REST APIs & JWT Authentication',
        unitLabel: 'Unit 4',
        semester: '2 YEAR',
        summary: 'Express middleware, routing, request validation, password hashing, and stateless JWT cookies.',
        contentMarkdown:
          '## Unit 4: Backend Web Development\n\n- **Express Pipeline**: Middleware chain, route params, error-handling middleware.\n- **REST Principles**: Resource URIs, HTTP verbs (`GET`, `POST`, `PUT`, `DELETE`).\n- **Auth & Security**: Bcrypt hashing, HttpOnly cookies, JWT verification, rate limiting.',
      },
      {
        title: 'Unit 1 & 3: Cloud Computing Models (IaaS, PaaS, SaaS) & Virtualization',
        unitLabel: 'Unit 1 & 3',
        semester: '3 YEAR',
        summary: 'NIST cloud characteristics, hypervisors, Docker containers, and auto-scaling load balancers.',
        contentMarkdown:
          '## Unit 1 & 3: Cloud Computing Core\n\n- **Service Models**: IaaS, PaaS, SaaS, FaaS (Serverless).\n- **Deployment**: Public, Private, Hybrid, Multi-cloud.\n- **Containers**: VMs vs Docker containers, Dockerfiles, orchestration concepts.',
      },
      {
        title: 'Unit 2 & 4: CI/CD Pipelines, Microservices & Cloud Deployment',
        unitLabel: 'Unit 2 & 4',
        semester: '4 YEAR',
        summary: 'Git workflows, automated testing, environment secrets, CDN edge caching, and observability.',
        contentMarkdown:
          '## Unit 2 & 4: Cloud DevOps & Architecture\n\n- **CI/CD**: Automated build, lint, test, and zero-downtime deployments.\n- **Scalability**: Horizontal scaling, caching layers, message queues, health checks.',
      },
    ],
  },
];

function extractCookies(res, existing = new Map()) {
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const raw of setCookies) {
    const firstPart = raw.split(';')[0];
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx > 0) {
      const name = firstPart.slice(0, eqIdx).trim();
      const val = firstPart.slice(eqIdx + 1).trim();
      if (!val || raw.toLowerCase().includes('max-age=0')) {
        existing.delete(name);
      } else {
        existing.set(name, val);
      }
    }
  }
  return existing;
}

function cookieHeader(jar) {
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

async function apiCall(path, { method = 'GET', body, jar = new Map() } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(jar.size ? { Cookie: cookieHeader(jar) } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  extractCookies(res, jar);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data?.error || `HTTP ${res.status} on ${path}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function seedDemo() {
  const adminJar = new Map();
  await apiCall('/auth/staff-login', {
    method: 'POST',
    body: { loginId: CHIEF_LOGIN_ID, password: CHIEF_PASSWORD },
    jar: adminJar,
  });

  const overview = await apiCall('/chief-admin/overview', { jar: adminJar });
  const existingStaffMap = new Map(
    (overview.staff || []).map((s) => [s.loginId, s])
  );

  for (const teacher of DEMO_TEACHERS) {
    if (!existingStaffMap.has(teacher.loginId)) {
      await apiCall('/chief-admin/staff', {
        method: 'POST',
        body: {
          loginId: teacher.loginId,
          displayName: teacher.displayName,
          role: 'teacher',
          departmentCode: 'CA',
          password: DEMO_TEACHER_PASSWORD,
        },
        jar: adminJar,
      });
      console.log(`Created demo teacher: ${teacher.loginId} (${teacher.displayName})`);
    } else {
      console.log(`Demo teacher already exists: ${teacher.loginId}`);
    }

    const teacherJar = new Map();
    await apiCall('/auth/staff-login', {
      method: 'POST',
      body: { loginId: teacher.loginId, password: DEMO_TEACHER_PASSWORD },
      jar: teacherJar,
    });

    const tOverview = await apiCall('/teacher/overview', { jar: teacherJar });
    const existingSubjKeys = new Set(
      (tOverview.subjects || []).map(
        (s) => `${s.department_code}|${s.course_name}|${s.target_year}|${s.subject_name}`
      )
    );
    const existingNoteTitles = new Set(
      (tOverview.notes || []).map((n) => n.title)
    );

    for (const yr of ['1 YEAR', '2 YEAR', '3 YEAR', '4 YEAR']) {
      const key = `CA|BCA|${yr}|${teacher.subject}`;
      if (!existingSubjKeys.has(key)) {
        await apiCall('/teacher/subjects', {
          method: 'POST',
          body: {
            departmentCode: 'CA',
            courseName: 'BCA',
            targetYear: yr,
            subjectName: teacher.subject,
          },
          jar: teacherJar,
        });
      }
    }

    let createdNotes = 0;
    for (const note of teacher.notes) {
      if (!existingNoteTitles.has(note.title)) {
        await apiCall('/teacher/notes', {
          method: 'POST',
          body: {
            title: note.title,
            subjectName: teacher.subject,
            unitLabel: note.unitLabel,
            departmentCode: 'CA',
            courseFilter: 'BCA',
            semester: note.semester,
            summary: note.summary,
            contentMarkdown: note.contentMarkdown,
          },
          jar: teacherJar,
        });
        createdNotes++;
      }
    }
    console.log(
      `  -> ${teacher.subject}: ${createdNotes} new unit-wise notes added (total ${teacher.notes.length})`
    );
  }
}

async function cleanupDemo() {
  const adminJar = new Map();
  await apiCall('/auth/staff-login', {
    method: 'POST',
    body: { loginId: CHIEF_LOGIN_ID, password: CHIEF_PASSWORD },
    jar: adminJar,
  });

  const demoIds = new Set(DEMO_TEACHERS.map((t) => t.loginId));
  const overview = await apiCall('/chief-admin/overview', { jar: adminJar });
  const demoStaff = (overview.staff || []).filter((s) => demoIds.has(s.loginId));

  // Delete all notes & subjects belonging to demo teachers first
  for (const staff of demoStaff) {
    const teacherJar = new Map();
    try {
      await apiCall('/auth/staff-login', {
        method: 'POST',
        body: { loginId: staff.loginId, password: DEMO_TEACHER_PASSWORD },
        jar: teacherJar,
      });
      const tOverview = await apiCall('/teacher/overview', { jar: teacherJar });
      for (const note of tOverview.notes || []) {
        await apiCall(`/teacher/notes/${note.id}`, {
          method: 'DELETE',
          jar: teacherJar,
        });
      }
      for (const subj of tOverview.subjects || []) {
        await apiCall(`/teacher/subjects/${subj.id}`, {
          method: 'DELETE',
          jar: teacherJar,
        });
      }
      console.log(
        `Cleaned ${(tOverview.notes || []).length} notes and ${(tOverview.subjects || []).length} subjects for ${staff.loginId}`
      );
    } catch (err) {
      console.warn(`Could not log in as ${staff.loginId} for note cleanup: ${err.message}`);
    }

    await apiCall(`/chief-admin/staff/${staff.id}`, {
      method: 'DELETE',
      jar: adminJar,
    });
    console.log(`Deleted demo teacher account: ${staff.loginId}`);
  }
}

const mode = process.argv[2];
if (mode === '--seed') {
  seedDemo()
    .then(() => console.log('Demo BCA teachers & unit-wise notes seeded successfully.'))
    .catch((err) => {
      console.error('Demo seed error:', err);
      process.exit(1);
    });
} else if (mode === '--cleanup') {
  cleanupDemo()
    .then(() => console.log('All demo BCA teachers, subjects, and notes deleted cleanly.'))
    .catch((err) => {
      console.error('Demo cleanup error:', err);
      process.exit(1);
    });
} else {
  console.error('Specify --seed or --cleanup');
  process.exit(1);
}
