/**
 * University of Auckland stop. The degree's figures are the final transcript's (December 2026):
 * cumulative GPA 8.125 / 9, First Class Honours, completed 9 December 2026. The Dean's Honours
 * List years (2023, 2024 and 2026) are as Richman gave them; the transcript does not list them.
 */
import { SESA_SITE } from './links';
import type { Page } from './types';

export const GPA = '8.125 / 9';

export const studyPages: Page[] = [
  {
    id: 'degree',
    kicker: 'The University of Auckland',
    title: 'Software Engineering (Honours)',
    subtitle: 'Bachelor of Engineering (Honours), First Class Honours',
    period: '2023–2026',
    stats: [
      { value: 'First', label: 'Class Honours' },
      { value: '8.125', label: 'cumulative GPA, out of 9' },
    ],
    blocks: [
      {
        type: 'text',
        text: 'Finished in December 2026 with **First Class Honours** and a GPA of **8.125** out of 9, after a straight-A+ final semester.',
      },
      {
        type: 'facts',
        items: [
          { label: 'Completed', value: 'December 2026, First Class Honours' },
          { label: 'Cumulative GPA', value: GPA },
          { label: 'Honours', value: 'Dean\'s Honours List 2023, 2024 & 2026, top 5% of cohort' },
        ],
      },
      {
        type: 'text',
        text: '**Relevant coursework:** Object-Oriented Programming (A+), Database Systems (A+), Software Quality Assurance (A+), Agile and Lean Software Development (A+), Research Project (A+), Data Structures and Algorithms, Operating Systems, Software Architecture, Networks and Security.',
      },
      { type: 'tags', items: ['Java', 'Databases', 'Algorithms', 'Architecture'] },
    ],
  },
  {
    id: 'sesa',
    kicker: 'Student association',
    title: 'SESA',
    subtitle: 'Treasurer, previously Social Events Lead',
    period: 'Social Events Lead 2024–2025 · Treasurer 2026–present',
    stats: [{ value: '4', label: 'coordinators I led as Social Events Lead' }],
    blocks: [
      {
        type: 'text',
        text: 'The Software Engineering Student Association is the University of Auckland club for software students. I look after its money, and before that I ran its social events.',
      },
      {
        type: 'list',
        items: [
          'As **Treasurer**: budgets, payment batches and reconciliation in Xero, with a receipt attached to every payment.',
          'Designed a repeatable **AI-assisted reimbursement workflow** with a **human approval step** before anything is paid.',
          'As **Social Events Lead**: led a team of 4 coordinators organising events for software students.',
        ],
      },
      { type: 'links', links: [{ label: 'SESA website', href: SESA_SITE, kind: 'other' }] },
    ],
  },
  {
    id: 'wdcc',
    kicker: 'Student club',
    title: 'WDCC',
    subtitle: 'Web Development and Consulting Club',
    blocks: [
      {
        type: 'text',
        text: 'Through the University of Auckland\'s Web Development and Consulting Club I worked on the Virtual Patient Simulator, a real tool used in medical teaching. You can read about what I built on the Projects stop.',
      },
    ],
  },
];
