export interface TeamMember {
  id: string;
  name: string; // TODO: real name
  role: string; // TODO: real role
  line: string; // <= 18 words, what they do on RoomFit
  photo?: string; // /team/<id>.webp, 3:4, optional
  pixel: {
    skin: string;
    hair: string;
    top: string;
  };
  links?: Array<{ label: string; href: string }>;
}

export const GROUP_PHOTO = '/team/group.webp';

export const TEAM: TeamMember[] = [
  {
    id: 'member-01',
    name: 'Sumedh K',
    role: 'Frontend & Interactive UI',
    line: 'Built the 3D landing world, drafting studio, and interactive motion systems.',
    photo: '/team/member-01.jpeg',
    pixel: {
      skin: 'var(--rf-cream)',
      hair: 'var(--rf-ink)',
      top: 'var(--rf-forest)',
    },
    links: [{ label: 'GitHub', href: '#team-member-01' }],
  },
  {
    id: 'member-02',
    name: 'Karthik Prakash',
    role: 'Backend & Spatial Solver',
    line: 'Engineered the FastAPI server, floor-plan detection API, and layout optimizer.',
    photo: '/team/member-02.jpeg',
    pixel: {
      skin: 'var(--rf-cream)',
      hair: 'var(--rf-orange)',
      top: 'var(--rf-sun)',
    },
    links: [{ label: 'Site', href: '#team-member-02' }],
  },
  {
    id: 'member-03',
    name: 'Tarunika',
    role: 'Design Movements & Dataset',
    line: 'Researched historical design movements and compiled curated floor-plan datasets.',
    photo: '/team/member-03.jpeg',
    pixel: {
      skin: 'var(--rf-cream)',
      hair: 'var(--rf-brick)',
      top: 'var(--rf-sea-deep)',
    },
    links: [{ label: 'LinkedIn', href: '#team-member-03' }],
  },
  {
    id: 'member-04',
    name: 'Amritha',
    role: 'Design Movements & Dataset',
    line: 'Compiled movement palettes, spatial datasets, and material finish references.',
    photo: '/team/member-04.jpeg',
    pixel: {
      skin: 'var(--rf-cream)',
      hair: 'var(--rf-ink)',
      top: 'var(--rf-orange)',
    },
    links: [{ label: 'GitHub', href: '#team-member-04' }],
  },
];
