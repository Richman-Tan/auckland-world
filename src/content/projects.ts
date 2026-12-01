/** Sky Tower stop: the things I have built. Source of truth for facts is the CV. */
import { ABYSSAL_GARDEN_REPO, DEMENTIAGUIDE_REPO, HOLLOWTIDE_LIVE, HOLLOWTIDE_REPO, VPS_LIVE, VPS_REPO } from './links';
import type { Page } from './types';

export const projectPages: Page[] = [
  {
    id: 'dementiaguide',
    kicker: 'Final-year research project',
    title: 'DementiaGuide AI',
    subtitle: 'An iOS care assistant with a talking 3D avatar',
    period: '2026',
    stats: [
      { value: '449', label: 'curated passages behind every answer' },
      { value: '13', label: 'sources in the systematic review' },
    ],
    blocks: [
      {
        type: 'text',
        text: 'DementiaGuide AI is an iOS assistant that answers dementia-care questions in plain language. It is my final-year research project, built with a project partner, with a focus on answers you can trust.',
      },
      { type: 'media', media: { src: '/media/dementiaguide-app.webp', alt: 'Four screens from the DementiaGuide AI app: the 3D avatar speaking, a chat answering a carer support question, the cited source card, and the sources list under the answer', width: 1200, height: 683, caption: 'The avatar, a grounded answer and its cited source (from the final report)' } },
      {
        type: 'list',
        items: [
          'Retrieval-augmented generation (RAG) over **449 curated passages**, so every answer is grounded in a source you can cite.',
          '**Hybrid search**, combining vector and keyword matching, to find the right passage.',
          'A **real-time 3D speaking avatar** that reads the answer aloud.',
          'Evaluation rebuilt around **deterministic retrieval and safety metrics** after an LLM judge turned out to discriminate poorly.',
          'A **systematic review of 13 sources** on AI-assisted dementia care, with WHO health-AI ethics guidance applied to the safety and privacy design.',
        ],
      },
      { type: 'media', media: { src: '/media/dementiaguide-lipsync.webp', alt: 'Three frames of the 3D avatar showing distinct mouth shapes for the sounds b, ah and f', width: 1200, height: 504, caption: 'Lip-sync: distinct mouth shapes from the final pipeline' } },
      { type: 'tags', items: ['React Native (Expo)', 'TypeScript', 'RAG', 'Hybrid search', 'PostgreSQL', 'ElevenLabs'] },
      { type: 'links', links: [{ label: 'Source on GitHub', href: DEMENTIAGUIDE_REPO, kind: 'repo', primary: true }] },
    ],
  },
  {
    id: 'wie-academy',
    kicker: 'SOFTENG 761 team project',
    title: 'WIE Academy',
    subtitle: 'A gamified engineering-pathways platform',
    period: 'Aug – Oct 2026',
    stats: [{ value: '8', label: 'in the team, with me as Scrum Master' }],
    blocks: [
      {
        type: 'text',
        text: 'A web platform, built for the University of Auckland\'s Women in Engineering Academy, that helps high school students explore engineering pathways through a small game. The Academy is a real client with real students. I was **Scrum Master** for a team of 8.',
      },
      { type: 'media', media: { src: '/media/wie-campus-map.webp', alt: 'The pixel-art Engineering Map: a small campus with Biomedical, WIE Academy, Shop, Courtyard, Civil, Electrical and Software areas to pick from', width: 1000, height: 721, caption: 'The campus map: pick an area to see what is there, then walk to it' } },
      {
        type: 'text',
        text: 'My own work was the **TypeScript migration**, the **campus map and walk scene**, an **arrival-letter cutscene**, **Vercel deploys from CI**, and the **campus shop**.',
      },
      { type: 'media', media: { src: '/media/wie-arrival-letter.webp', alt: 'A pixel-art pair of paws holding an open envelope with a wax seal and a rolled letter inside', width: 900, height: 753, caption: 'The arrival-letter cutscene that welcomes each new student' } },
      { type: 'media', media: { src: '/media/wie-campus-shop.webp', alt: 'The pixel-art campus shop: a counter with gems and potions, a rabbit shopkeeper, shelves of jars and hats, and the player cat in front', width: 1100, height: 492, caption: 'The campus shop, where coins earned in the game buy hats and outfits' } },
      { type: 'tags', items: ['React', 'Phaser', 'TypeScript', 'Node / Express', 'Supabase Postgres', 'Payload CMS', 'Vercel'] },
      { type: 'text', text: 'The repository stays private until after exams, so there are no links here yet.' },
    ],
  },
  {
    // Facts from the project's own README and its shipped file (237.5 KiB at v1.4.1, under the build's
    // 240 KiB budget). The credit to the original is part of the entry, not a footnote.
    id: 'hollowtide',
    kicker: 'Personal project',
    title: 'Hollowtide',
    subtitle: 'An underwater world to swim through, in one HTML file',
    period: 'Nov – Dec 2026',
    stats: [
      { value: '240 KiB', label: 'budget for the whole world, as one HTML file' },
      { value: '16', label: 'sights to find for the logbook' },
    ],
    blocks: [
      {
        type: 'text',
        text: 'Hollowtide is an underwater world you swim through in the browser: kelp forests, shafts of light, a wreck, mantas, turtles and jellyfish, by day, at dusk or by moonlight. It is drawn with **WebGPU**, with no engine and no asset files. The world is generated as the page loads, and the page is **one HTML file** that the build keeps under **240 KiB**.',
      },
      { type: 'media', media: { src: '/media/hollowtide-hero.webp', alt: 'Underwater, the swimmer\'s gloved arms stretched out towards a stone whale\'s tail standing among tall kelp', width: 1200, height: 675, caption: 'Swimming towards the whale\'s tail, at noon' } },
      {
        type: 'text',
        text: `The world itself (its design, layout and shading) is ported from [Abyssal Garden](${ABYSSAL_GARDEN_REPO}) by Noniv. Hollowtide began as a from-scratch rebuild of that scene in a typed, modular, tested codebase, and its world and frames are still checked against the original, to the checksum and to the pixel. What I added is on top:`,
      },
      {
        type: 'list',
        items: [
          'A **swimmer with a body**: a breaststroke you can see, legs and fins when you look down, a scooter and a lamp.',
          '**Loading in about half the time** without freezing the page, by building the world in workers while the shaders compile.',
          '**Three lights** (noon, dusk and moonlight), and a sea that glows at night where you stir it.',
          'More life: **turtles, jellyfish, and a humpback whale** that comes down with her calf every few minutes.',
          'A **logbook of 16 sights** to find, a photo mode and a guided tour.',
        ],
      },
      { type: 'media', media: { src: '/media/hollowtide-whale.webp', alt: 'A humpback whale and her pale calf swimming through open water between rock walls', width: 1200, height: 675, caption: 'The whale and her calf' } },
      { type: 'media', media: { src: '/media/hollowtide-moon.webp', alt: 'The whale\'s tail among kelp by moonlight, the dark water full of glowing green specks', width: 1200, height: 675, caption: 'By moonlight the water glows' } },
      { type: 'text', text: 'It needs WebGPU, so a current Chrome, Edge or Safari.' },
      { type: 'tags', items: ['WebGPU', 'WGSL', 'TypeScript', 'Web Workers', 'esbuild', 'Vitest', 'Playwright'] },
      {
        type: 'links',
        links: [
          { label: 'Swim in it', href: HOLLOWTIDE_LIVE, kind: 'live', primary: true },
          { label: 'Source on GitHub', href: HOLLOWTIDE_REPO, kind: 'repo' },
        ],
      },
    ],
  },
  {
    id: 'chudvents',
    kicker: 'CS732 team project',
    title: 'Chudvents',
    subtitle: 'Club event discovery with a friends system',
    period: 'Mar – May 2026',
    stats: [{ value: '9', label: 'in the team' }],
    blocks: [
      {
        type: 'text',
        text: 'A web app for finding university club events and seeing which ones your friends are going to. Built in a team of 9 for CS732.',
      },
      { type: 'media', media: { src: '/media/chudvents-feed.webp', alt: 'The Chudvents event feed: category filters across the top and cards for upcoming university club events', width: 1200, height: 604, caption: 'The event feed' } },
      { type: 'tags', items: ['React', 'TypeScript', 'Express', 'MongoDB', 'Firebase Auth'] },
    ],
  },
  {
    id: 'vps',
    kicker: 'WDCC',
    title: 'Virtual Patient Simulator',
    subtitle: 'Media pipeline and scenario authoring for medical teaching',
    stats: [{ value: '4,000+', label: 'students served by the image pipeline' }],
    blocks: [
      {
        type: 'text',
        text: 'A simulator that University of Auckland Medical and Health Science students use to work through patient cases. I built the **image-upload pipeline** that serves **4,000+ students**, storing media in MongoDB GridFS and syncing its metadata with Firestore.',
      },
      {
        type: 'text',
        text: 'I also built the **scenario-authoring UI** educators use to create and edit cases, with data access wrapped in custom React hooks so they can embed rich media without touching code.',
      },
      { type: 'tags', items: ['Next.js', 'React', 'TypeScript', 'Tailwind CSS', 'MongoDB', 'Firestore', 'GitHub Actions', 'Fly.io'] },
      {
        type: 'links',
        links: [
          { label: 'Live site', href: VPS_LIVE, kind: 'live', primary: true },
          { label: 'Source on GitHub', href: VPS_REPO, kind: 'repo' },
        ],
      },
    ],
  },
  {
    id: 'this-site',
    kicker: 'You are standing in it',
    title: 'This site',
    subtitle: 'A small plane over real central Auckland',
    stats: [{ value: '33,000', label: 'or so real buildings, from OpenStreetMap' }],
    blocks: [
      {
        type: 'text',
        text: 'The world you are flying over is built from open data. The buildings come from **OpenStreetMap** footprints, with heights taken from **LINZ LiDAR** surveys, and the scene is drawn with **three.js** at a deliberately low resolution so it stays crisp and pixelated.',
      },
      {
        type: 'text',
        text: 'Everything you can read here also exists as a plain page with no JavaScript, for screen readers, slow connections and anyone who would rather skim.',
      },
      { type: 'media', media: { src: '/media/this-site.webp', alt: 'The pixel plane flying over Wynyard Quarter towards the Sky Tower, with the flight HUD along the bottom', width: 1200, height: 608, caption: 'Over Wynyard Quarter, heading for the Sky Tower' } },
      { type: 'tags', items: ['TypeScript', 'three.js', 'Vite', 'OpenStreetMap', 'LINZ LiDAR'] },
    ],
  },
];
