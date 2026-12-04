import { CatalogItem, PlacedFurnitureItem, RoomDimensions, SamplePreset } from '../types/roomfit';

export const FURNITURE_CATALOG: CatalogItem[] = [
  { id: 'cat-sofa-3', name: '3-Seat Sofa', category: 'Seating', widthCm: 220, depthCm: 95, icon: 'weekend', variant: 'sofa' },
  { id: 'cat-lounge-chair', name: 'Lounge Chair', category: 'Seating', widthCm: 78, depthCm: 82, icon: 'chair', variant: 'chair' },
  { id: 'cat-dining-chair', name: 'Dining Chair', category: 'Seating', widthCm: 52, depthCm: 54, icon: 'chair_alt', variant: 'chair' },
  { id: 'cat-coffee-table', name: 'Coffee Table', category: 'Tables', widthCm: 120, depthCm: 65, icon: 'table_restaurant', variant: 'table' },
  { id: 'cat-work-desk', name: 'Oak Desk', category: 'Tables', widthCm: 140, depthCm: 70, icon: 'desk', variant: 'desk' },
  { id: 'cat-side-table', name: 'Side Table', category: 'Tables', widthCm: 50, depthCm: 50, icon: 'table_bar', variant: 'table' },
  { id: 'cat-queen-bed', name: 'Queen Bed', category: 'Beds', widthCm: 165, depthCm: 210, icon: 'bed', variant: 'bed' },
  { id: 'cat-daybed', name: 'Single Daybed', category: 'Beds', widthCm: 98, depthCm: 198, icon: 'single_bed', variant: 'bed' },
  { id: 'cat-bookshelf', name: 'Bookshelf', category: 'Storage', widthCm: 110, depthCm: 38, icon: 'shelves', variant: 'shelf' },
  { id: 'cat-wardrobe', name: 'Wardrobe', category: 'Storage', widthCm: 140, depthCm: 60, icon: 'door_sliding', variant: 'shelf' },
  { id: 'cat-floor-plant', name: 'Floor Plant', category: 'Decor', widthCm: 45, depthCm: 45, icon: 'potted_plant', variant: 'plant' },
  { id: 'cat-floor-lamp', name: 'Floor Lamp', category: 'Decor', widthCm: 40, depthCm: 40, icon: 'floor_lamp', variant: 'lamp' },
];

export const LAYOUT_PREVIEW_IMAGES = {
  openFlow:
    'https://lh3.googleusercontent.com/aida/ALJJyrA74bx38EoCOZbRLRDqE8aw3YchEq9wEjWii5qibS45PQxnrk5kulB_Ks0c934FgJm2_tXPlWwTXMX7yq4TfF93GUMRRzzHyEcU-Bw_6xkkAy66ZlJeHkJx37oSgPWudwpj7qipNKNQW9crv-2AYshG5DebfP2Un7e5DDCZhNPow8HVSmUNs14oGpWkBedeET7KqTQklHJJbadrMvxcJHLbTKOGF3O3wBonGEUPPOiOGUfb3Zz7LSHIb0I',
  cozyCorner:
    'https://lh3.googleusercontent.com/aida/ALJJyrAysYqpSJsbhvCICjEPC-vMG2uRQuolAMs35R1oSqYUhT8aoFZ3gdS_SWwY8t8Wb-I3yEpGL-dO7hlDaqAfXc4Wxk0TkbIPtkYrBaxr1JTWXfAddMYZSQGN4oejpv5anhX1ddoPc19r7ijPfR1M7CzrY3y57HrORf2mJ-gMwvvvoPAtQ4F1obWBF6hGBE8IMQNirasfxkAtw6dn817OFDpyHkdGZc57a8vAt3xrbqaVtZARt3PpFXPVtj4XUQ',
  daylightFirst:
    'https://lh3.googleusercontent.com/aida/ALJJyrBWqWroZvkwJpf-qezteElkcmtiak7NBt9SAZB1yxboQr5eug0Z9KvSov1iVgl-eQui3UI3MszwjlUZk1L9fQWZhOilKu4UZeKYwqajXIq5h-2Bh8M6pSzuSF4EfvlLip2Fl_ssbHB5TMxv5tUPP3xtQGIKtTvL_AG0xwEMGRRYu6wLhj8EQHtXDiGmyLvHfzc0GvEmVJbD-wxBHsE0m_WNMhQ8Nj8QO1pcelqyF16LDsaSM7b1ZvRTJ8RQbYrooA',
  socialHub:
    'https://lh3.googleusercontent.com/aida/ALJJyrBNJitI1_wO-Oksd86BeH19i7SK9UW_ZqET018Myywor66EfC7VGN-sOQDrEVP2RR-0I-QuzeRVBBTQD7nIjUV3cWTYJ2QtNKrgUuZhnke_Q4A9BHyRFtwhS2yW5EYk_gizTTLTyqhm1ir3EvV2tO83uRYfZwUAM9gmz4VjHQ5iylOXudqhFHWr4iltwbf-INg3l6Pndo2pt5wKohRkoouGQStfyBy-7ldM5Sk8R1BVpUxaG7JOJD__58s',
};

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'nordic-living',
    name: 'Nordic Living Room',
    subtitle: '4.8 × 3.9 m · 6 items',
    thumbnailUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrAXzo31XxJ6OpPn5uHNW7WBZQjllmJoiM90D8rUnd-O3g1juF_u8pgW4o9L0HHB9NSIEAZNve0XiHYFx_jpi2jTPkAVBNmyoosf8oTKSoejrV_fCsTZmz9CBIe3OjKQDZRvXLMI3HmX0LrtM1_a087AEFmuZ4Qzz8HigNL3j8ALpA2TaD47dGSMrkMFn6lT0rajJvPiP8X9d8YU66zE6A4HJQfybarM6nTZj9Z42eKNnDrr6pCQQ-Kk0kqF',
    reviewImageUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrC9dGvnuJ49QKPDULDKSwpRoyNu8WjDjSV9iq8vcgorSI6lhoJAaWZ_Gv_K0G4J8kT9JkIVZzhA7eRRMEd0zLtyyVYkwqZB3AL6SuG1b-bf-HZD_FLiKN-bgrjQ3QjkDCEmb_yVHH1Tg-Utx0DcRWSZY7xhl6hU6EoehRNqwYh6Ar__rFV6ozu0dt8C-y7mmWRAwX4tqURpkmuUAccGatxKjoXHly3eZ5I7PPkQOdG6cgu0RGCOS2qANPDc',
    dimensions: { width: 4.8, length: 3.9, height: 2.75 },
    openings: [
      { id: 'win-1', type: 'window', label: 'Window · 2.10 m', wall: 'top', offsetRatio: 0.5, widthM: 2.1 },
      { id: 'door-1', type: 'door', label: 'Door · 0.90 m', wall: 'bottom', offsetRatio: 0.2, widthM: 0.9 },
    ],
    detectedItems: [
      {
        id: 'sofa-1',
        name: '3-Seat Sofa',
        category: 'Seating',
        widthCm: 220,
        depthCm: 95,
        included: true,
        icon: 'weekend',
        overlayBox: { topPct: 30, leftPct: 22, widthPct: 36, heightPct: 18 },
      },
      {
        id: 'table-1',
        name: 'Oak Coffee Table',
        category: 'Tables',
        widthCm: 120,
        depthCm: 65,
        included: true,
        icon: 'table_restaurant',
        overlayBox: { topPct: 52, leftPct: 28, widthPct: 22, heightPct: 12 },
      },
      {
        id: 'chair-1',
        name: 'Accent Chair',
        category: 'Seating',
        widthCm: 78,
        depthCm: 82,
        included: true,
        icon: 'chair',
        overlayBox: { topPct: 34, leftPct: 68, widthPct: 16, heightPct: 18 },
      },
      {
        id: 'shelf-1',
        name: 'Bookshelf',
        category: 'Storage',
        widthCm: 110,
        depthCm: 38,
        included: true,
        icon: 'shelves',
        overlayBox: { topPct: 68, leftPct: 62, widthPct: 22, heightPct: 16 },
      },
      {
        id: 'lamp-1',
        name: 'Floor Lamp',
        category: 'Decor',
        widthCm: 42,
        depthCm: 42,
        included: false,
        icon: 'floor_lamp',
        overlayBox: { topPct: 24, leftPct: 14, widthPct: 9, heightPct: 10 },
      },
    ],
    layouts: [
      {
        id: 'open-flow',
        name: 'Open flow',
        description: 'Unobstructed central walkway from entry to window.',
        previewImageUrl: LAYOUT_PREVIEW_IMAGES.openFlow,
        metrics: { movement: 95, light: 89, space: 92, total: 92 },
        items: [
          { id: 'sofa-1', name: '3-Seat Sofa', category: 'Seating', widthCm: 220, depthCm: 95, x: 2.15, y: 1.05, rotation: 0, icon: 'weekend', variant: 'sofa' },
          { id: 'table-1', name: 'Oak Coffee Table', category: 'Tables', widthCm: 120, depthCm: 65, x: 2.15, y: 2.0, rotation: 0, icon: 'table_restaurant', variant: 'table' },
          { id: 'chair-1', name: 'Accent Chair', category: 'Seating', widthCm: 78, depthCm: 82, x: 3.65, y: 2.15, rotation: 315, icon: 'chair', variant: 'chair' },
          { id: 'shelf-1', name: 'Bookshelf', category: 'Storage', widthCm: 110, depthCm: 38, x: 4.35, y: 1.1, rotation: 90, icon: 'shelves', variant: 'shelf' },
          { id: 'plant-1', name: 'Floor Plant', category: 'Decor', widthCm: 45, depthCm: 45, x: 0.6, y: 0.6, rotation: 0, icon: 'potted_plant', variant: 'plant' },
        ],
      },
      {
        id: 'cozy-corner',
        name: 'Cozy corner',
        description: 'Anchored corner seating with dedicated reading nook.',
        previewImageUrl: LAYOUT_PREVIEW_IMAGES.cozyCorner,
        metrics: { movement: 84, light: 86, space: 94, total: 88 },
        items: [
          { id: 'sofa-1', name: '3-Seat Sofa', category: 'Seating', widthCm: 220, depthCm: 95, x: 1.35, y: 1.1, rotation: 0, icon: 'weekend', variant: 'sofa' },
          { id: 'table-1', name: 'Oak Coffee Table', category: 'Tables', widthCm: 120, depthCm: 65, x: 1.5, y: 2.05, rotation: 0, icon: 'table_restaurant', variant: 'table' },
          { id: 'chair-1', name: 'Accent Chair', category: 'Seating', widthCm: 78, depthCm: 82, x: 3.8, y: 1.25, rotation: 225, icon: 'chair', variant: 'chair' },
          { id: 'shelf-1', name: 'Bookshelf', category: 'Storage', widthCm: 110, depthCm: 38, x: 4.3, y: 2.7, rotation: 90, icon: 'shelves', variant: 'shelf' },
        ],
      },
      {
        id: 'daylight-first',
        name: 'Daylight first',
        description: 'Seating oriented toward windows for maximum natural light.',
        previewImageUrl: LAYOUT_PREVIEW_IMAGES.daylightFirst,
        metrics: { movement: 82, light: 96, space: 80, total: 86 },
        items: [
          { id: 'sofa-1', name: '3-Seat Sofa', category: 'Seating', widthCm: 220, depthCm: 95, x: 2.4, y: 2.45, rotation: 180, icon: 'weekend', variant: 'sofa' },
          { id: 'table-1', name: 'Oak Coffee Table', category: 'Tables', widthCm: 120, depthCm: 65, x: 2.4, y: 1.55, rotation: 0, icon: 'table_restaurant', variant: 'table' },
          { id: 'chair-1', name: 'Accent Chair', category: 'Seating', widthCm: 78, depthCm: 82, x: 0.95, y: 1.45, rotation: 45, icon: 'chair', variant: 'chair' },
          { id: 'shelf-1', name: 'Bookshelf', category: 'Storage', widthCm: 110, depthCm: 38, x: 4.35, y: 1.95, rotation: 90, icon: 'shelves', variant: 'shelf' },
        ],
      },
      {
        id: 'social-hub',
        name: 'Social hub',
        description: 'Balanced face-to-face seating around a central table.',
        previewImageUrl: LAYOUT_PREVIEW_IMAGES.socialHub,
        metrics: { movement: 83, light: 85, space: 84, total: 84 },
        items: [
          { id: 'sofa-1', name: '3-Seat Sofa', category: 'Seating', widthCm: 220, depthCm: 95, x: 1.75, y: 1.25, rotation: 0, icon: 'weekend', variant: 'sofa' },
          { id: 'table-1', name: 'Oak Coffee Table', category: 'Tables', widthCm: 120, depthCm: 65, x: 2.35, y: 2.1, rotation: 0, icon: 'table_restaurant', variant: 'table' },
          { id: 'chair-1', name: 'Accent Chair', category: 'Seating', widthCm: 78, depthCm: 82, x: 3.45, y: 2.35, rotation: 270, icon: 'chair', variant: 'chair' },
          { id: 'shelf-1', name: 'Bookshelf', category: 'Storage', widthCm: 110, depthCm: 38, x: 3.9, y: 0.7, rotation: 0, icon: 'shelves', variant: 'shelf' },
        ],
      },
    ],
  },
  {
    id: 'primary-bedroom',
    name: 'Primary Bedroom',
    subtitle: '4.2 × 3.8 m · 4 items',
    thumbnailUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrDtmPWfKANuNbcRNOWIP4nMLF589Q5MwUa9z9ZxvN1W82AFpftmNW2EBei5nS5C8zhOnbZL_YmAQje8q5h-0WJhGEjmOzoD_Vq68XwrzHk8Hz-cMpfR6hqrmf3z7EFp1L6taiuO-B8LmCYfUSY1GiwjYt0Wavd2Ew2Bpg-M1Tx7Sp1vpn4gfe5ZoP-KQ7qdt0upQhHC1Ant3GZOgmtpPzd2-JVLepKK9u975DyMqSkr7FDPcq-2oeFu',
    reviewImageUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrDtmPWfKANuNbcRNOWIP4nMLF589Q5MwUa9z9ZxvN1W82AFpftmNW2EBei5nS5C8zhOnbZL_YmAQje8q5h-0WJhGEjmOzoD_Vq68XwrzHk8Hz-cMpfR6hqrmf3z7EFp1L6taiuO-B8LmCYfUSY1GiwjYt0Wavd2Ew2Bpg-M1Tx7Sp1vpn4gfe5ZoP-KQ7qdt0upQhHC1Ant3GZOgmtpPzd2-JVLepKK9u975DyMqSkr7FDPcq-2oeFu',
    dimensions: { width: 4.2, length: 3.8, height: 2.7 },
    openings: [
      { id: 'win-2', type: 'window', label: 'Window · 1.80 m', wall: 'top', offsetRatio: 0.52, widthM: 1.8 },
      { id: 'door-2', type: 'door', label: 'Door · 0.85 m', wall: 'bottom', offsetRatio: 0.18, widthM: 0.85 },
    ],
    detectedItems: [
      {
        id: 'bed-1',
        name: 'Queen Bed',
        category: 'Beds',
        widthCm: 165,
        depthCm: 210,
        included: true,
        icon: 'bed',
        overlayBox: { topPct: 24, leftPct: 30, widthPct: 36, heightPct: 44 },
      },
      {
        id: 'wardrobe-1',
        name: 'Wardrobe',
        category: 'Storage',
        widthCm: 140,
        depthCm: 60,
        included: true,
        icon: 'door_sliding',
        overlayBox: { topPct: 22, leftPct: 72, widthPct: 16, heightPct: 36 },
      },
      {
        id: 'chair-2',
        name: 'Lounge Chair',
        category: 'Seating',
        widthCm: 78,
        depthCm: 82,
        included: true,
        icon: 'chair',
        overlayBox: { topPct: 68, leftPct: 66, widthPct: 16, heightPct: 18 },
      },
      {
        id: 'side-1',
        name: 'Side Table',
        category: 'Tables',
        widthCm: 50,
        depthCm: 50,
        included: true,
        icon: 'table_bar',
        overlayBox: { topPct: 26, leftPct: 16, widthPct: 11, heightPct: 12 },
      },
    ],
    layouts: [
      {
        id: 'open-flow',
        name: 'Open flow',
        description: 'Generous perimeter clearance around both sides of the bed.',
        previewImageUrl: LAYOUT_PREVIEW_IMAGES.openFlow,
        metrics: { movement: 94, light: 88, space: 91, total: 91 },
        items: [
          { id: 'bed-1', name: 'Queen Bed', category: 'Beds', widthCm: 165, depthCm: 210, x: 2.0, y: 1.4, rotation: 0, icon: 'bed', variant: 'bed' },
          { id: 'side-1', name: 'Side Table', category: 'Tables', widthCm: 50, depthCm: 50, x: 0.75, y: 0.75, rotation: 0, icon: 'table_bar', variant: 'table' },
          { id: 'wardrobe-1', name: 'Wardrobe', category: 'Storage', widthCm: 140, depthCm: 60, x: 3.7, y: 1.5, rotation: 90, icon: 'door_sliding', variant: 'shelf' },
          { id: 'chair-2', name: 'Lounge Chair', category: 'Seating', widthCm: 78, depthCm: 82, x: 3.35, y: 3.0, rotation: 315, icon: 'chair', variant: 'chair' },
        ],
      },
      {
        id: 'cozy-corner',
        name: 'Cozy corner',
        description: 'Quiet window corner lounge with tucked wardrobe wall.',
        previewImageUrl: LAYOUT_PREVIEW_IMAGES.cozyCorner,
        metrics: { movement: 85, light: 89, space: 93, total: 89 },
        items: [
          { id: 'bed-1', name: 'Queen Bed', category: 'Beds', widthCm: 165, depthCm: 210, x: 1.35, y: 1.45, rotation: 0, icon: 'bed', variant: 'bed' },
          { id: 'side-1', name: 'Side Table', category: 'Tables', widthCm: 50, depthCm: 50, x: 2.55, y: 0.75, rotation: 0, icon: 'table_bar', variant: 'table' },
          { id: 'wardrobe-1', name: 'Wardrobe', category: 'Storage', widthCm: 140, depthCm: 60, x: 3.7, y: 2.6, rotation: 90, icon: 'door_sliding', variant: 'shelf' },
          { id: 'chair-2', name: 'Lounge Chair', category: 'Seating', widthCm: 78, depthCm: 82, x: 3.35, y: 1.0, rotation: 225, icon: 'chair', variant: 'chair' },
        ],
      },
      {
        id: 'daylight-first',
        name: 'Daylight first',
        description: 'Morning sun alignment with clear window sightline.',
        previewImageUrl: LAYOUT_PREVIEW_IMAGES.daylightFirst,
        metrics: { movement: 83, light: 95, space: 84, total: 87 },
        items: [
          { id: 'bed-1', name: 'Queen Bed', category: 'Beds', widthCm: 165, depthCm: 210, x: 2.1, y: 2.15, rotation: 180, icon: 'bed', variant: 'bed' },
          { id: 'side-1', name: 'Side Table', category: 'Tables', widthCm: 50, depthCm: 50, x: 0.85, y: 2.45, rotation: 0, icon: 'table_bar', variant: 'table' },
          { id: 'wardrobe-1', name: 'Wardrobe', category: 'Storage', widthCm: 140, depthCm: 60, x: 3.7, y: 1.9, rotation: 90, icon: 'door_sliding', variant: 'shelf' },
          { id: 'chair-2', name: 'Lounge Chair', category: 'Seating', widthCm: 78, depthCm: 82, x: 1.0, y: 0.9, rotation: 45, icon: 'chair', variant: 'chair' },
        ],
      },
      {
        id: 'social-hub',
        name: 'Suite studio',
        description: 'Balanced sleeping and reading zone layout.',
        previewImageUrl: LAYOUT_PREVIEW_IMAGES.socialHub,
        metrics: { movement: 86, light: 84, space: 86, total: 85 },
        items: [
          { id: 'bed-1', name: 'Queen Bed', category: 'Beds', widthCm: 165, depthCm: 210, x: 1.4, y: 1.9, rotation: 90, icon: 'bed', variant: 'bed' },
          { id: 'side-1', name: 'Side Table', category: 'Tables', widthCm: 50, depthCm: 50, x: 0.7, y: 0.75, rotation: 0, icon: 'table_bar', variant: 'table' },
          { id: 'wardrobe-1', name: 'Wardrobe', category: 'Storage', widthCm: 140, depthCm: 60, x: 3.4, y: 0.65, rotation: 0, icon: 'door_sliding', variant: 'shelf' },
          { id: 'chair-2', name: 'Lounge Chair', category: 'Seating', widthCm: 78, depthCm: 82, x: 3.35, y: 2.8, rotation: 300, icon: 'chair', variant: 'chair' },
        ],
      },
    ],
  },
  {
    id: 'compact-studio',
    name: 'Compact Studio',
    subtitle: '6.4 × 4.9 m · 8 items',
    thumbnailUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrC1RJ51bqTF8saUiElVawkwhgo7DnqcHnyLSNPsWLxaJVQ9KEdkqjz9Zzde6-nUadSHOVShHgNluGPQK_lytdROH3VlpHTK-TN2ZKHzfBirDavQCy0mxb2T-y-i-jdslhWfkL1bMoW8pF9G3WDSJFC6hOx_xn7xsHQ_i0iS2WRIGKQS6iL8y0rmVzIgxC3keF4fJ22ivU4uUG0KVJrO99uksleUWHw7uXGQbxhAR77qo_OBuffz6w',
    reviewImageUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrC1RJ51bqTF8saUiElVawkwhgo7DnqcHnyLSNPsWLxaJVQ9KEdkqjz9Zzde6-nUadSHOVShHgNluGPQK_lytdROH3VlpHTK-TN2ZKHzfBirDavQCy0mxb2T-y-i-jdslhWfkL1bMoW8pF9G3WDSJFC6hOx_xn7xsHQ_i0iS2WRIGKQS6iL8y0rmVzIgxC3keF4fJ22ivU4uUG0KVJrO99uksleUWHw7uXGQbxhAR77qo_OBuffz6w',
    dimensions: { width: 6.4, length: 4.9, height: 2.85 },
    openings: [
      { id: 'win-3', type: 'window', label: 'Window · 2.60 m', wall: 'top', offsetRatio: 0.5, widthM: 2.6 },
      { id: 'door-3', type: 'door', label: 'Door · 0.90 m', wall: 'bottom', offsetRatio: 0.16, widthM: 0.9 },
    ],
    detectedItems: [
      {
        id: 'sofa-3',
        name: '3-Seat Sofa',
        category: 'Seating',
        widthCm: 220,
        depthCm: 95,
        included: true,
        icon: 'weekend',
        overlayBox: { topPct: 26, leftPct: 16, widthPct: 30, heightPct: 16 },
      },
      {
        id: 'bed-3',
        name: 'Single Daybed',
        category: 'Beds',
        widthCm: 98,
        depthCm: 198,
        included: true,
        icon: 'single_bed',
        overlayBox: { topPct: 24, leftPct: 68, widthPct: 16, heightPct: 34 },
      },
      {
        id: 'desk-3',
        name: 'Oak Desk',
        category: 'Tables',
        widthCm: 140,
        depthCm: 70,
        included: true,
        icon: 'desk',
        overlayBox: { topPct: 66, leftPct: 58, widthPct: 24, heightPct: 14 },
      },
      {
        id: 'table-3',
        name: 'Oak Coffee Table',
        category: 'Tables',
        widthCm: 120,
        depthCm: 65,
        included: true,
        icon: 'table_restaurant',
        overlayBox: { topPct: 48, leftPct: 22, widthPct: 20, heightPct: 12 },
      },
      {
        id: 'shelf-3',
        name: 'Bookshelf',
        category: 'Storage',
        widthCm: 110,
        depthCm: 38,
        included: true,
        icon: 'shelves',
        overlayBox: { topPct: 68, leftPct: 28, widthPct: 18, heightPct: 12 },
      },
    ],
    layouts: [
      {
        id: 'open-flow',
        name: 'Open flow',
        description: 'Distinct sleep, work, and lounge zones with clean central axis.',
        previewImageUrl: LAYOUT_PREVIEW_IMAGES.openFlow,
        metrics: { movement: 93, light: 90, space: 91, total: 91 },
        items: [
          { id: 'sofa-3', name: '3-Seat Sofa', category: 'Seating', widthCm: 220, depthCm: 95, x: 1.8, y: 1.2, rotation: 0, icon: 'weekend', variant: 'sofa' },
          { id: 'table-3', name: 'Oak Coffee Table', category: 'Tables', widthCm: 120, depthCm: 65, x: 1.8, y: 2.3, rotation: 0, icon: 'table_restaurant', variant: 'table' },
          { id: 'bed-3', name: 'Single Daybed', category: 'Beds', widthCm: 98, depthCm: 198, x: 5.4, y: 1.4, rotation: 0, icon: 'single_bed', variant: 'bed' },
          { id: 'desk-3', name: 'Oak Desk', category: 'Tables', widthCm: 140, depthCm: 70, x: 4.9, y: 3.8, rotation: 0, icon: 'desk', variant: 'desk' },
          { id: 'shelf-3', name: 'Bookshelf', category: 'Storage', widthCm: 110, depthCm: 38, x: 3.4, y: 0.7, rotation: 0, icon: 'shelves', variant: 'shelf' },
        ],
      },
      {
        id: 'cozy-corner',
        name: 'Zoned nook',
        description: 'Bookshelf divider separates sleeping alcove from living space.',
        previewImageUrl: LAYOUT_PREVIEW_IMAGES.cozyCorner,
        metrics: { movement: 85, light: 87, space: 95, total: 89 },
        items: [
          { id: 'sofa-3', name: '3-Seat Sofa', category: 'Seating', widthCm: 220, depthCm: 95, x: 1.6, y: 1.4, rotation: 0, icon: 'weekend', variant: 'sofa' },
          { id: 'table-3', name: 'Oak Coffee Table', category: 'Tables', widthCm: 120, depthCm: 65, x: 1.6, y: 2.4, rotation: 0, icon: 'table_restaurant', variant: 'table' },
          { id: 'bed-3', name: 'Single Daybed', category: 'Beds', widthCm: 98, depthCm: 198, x: 5.4, y: 1.5, rotation: 0, icon: 'single_bed', variant: 'bed' },
          { id: 'desk-3', name: 'Oak Desk', category: 'Tables', widthCm: 140, depthCm: 70, x: 5.0, y: 3.9, rotation: 0, icon: 'desk', variant: 'desk' },
          { id: 'shelf-3', name: 'Bookshelf', category: 'Storage', widthCm: 110, depthCm: 38, x: 3.9, y: 1.4, rotation: 90, icon: 'shelves', variant: 'shelf' },
        ],
      },
      {
        id: 'daylight-first',
        name: 'Daylight first',
        description: 'Work desk and sofa positioned near windows for bright studio hours.',
        previewImageUrl: LAYOUT_PREVIEW_IMAGES.daylightFirst,
        metrics: { movement: 84, light: 96, space: 85, total: 88 },
        items: [
          { id: 'sofa-3', name: '3-Seat Sofa', category: 'Seating', widthCm: 220, depthCm: 95, x: 1.8, y: 2.5, rotation: 180, icon: 'weekend', variant: 'sofa' },
          { id: 'table-3', name: 'Oak Coffee Table', category: 'Tables', widthCm: 120, depthCm: 65, x: 1.8, y: 1.6, rotation: 0, icon: 'table_restaurant', variant: 'table' },
          { id: 'bed-3', name: 'Single Daybed', category: 'Beds', widthCm: 98, depthCm: 198, x: 5.4, y: 3.4, rotation: 0, icon: 'single_bed', variant: 'bed' },
          { id: 'desk-3', name: 'Oak Desk', category: 'Tables', widthCm: 140, depthCm: 70, x: 4.5, y: 0.9, rotation: 0, icon: 'desk', variant: 'desk' },
          { id: 'shelf-3', name: 'Bookshelf', category: 'Storage', widthCm: 110, depthCm: 38, x: 0.6, y: 1.5, rotation: 90, icon: 'shelves', variant: 'shelf' },
        ],
      },
      {
        id: 'social-hub',
        name: 'Social hub',
        description: 'Central lounge setup ideal for hosting guests in a studio.',
        previewImageUrl: LAYOUT_PREVIEW_IMAGES.socialHub,
        metrics: { movement: 83, light: 86, space: 84, total: 84 },
        items: [
          { id: 'sofa-3', name: '3-Seat Sofa', category: 'Seating', widthCm: 220, depthCm: 95, x: 2.4, y: 1.5, rotation: 0, icon: 'weekend', variant: 'sofa' },
          { id: 'table-3', name: 'Oak Coffee Table', category: 'Tables', widthCm: 120, depthCm: 65, x: 2.4, y: 2.5, rotation: 0, icon: 'table_restaurant', variant: 'table' },
          { id: 'bed-3', name: 'Single Daybed', category: 'Beds', widthCm: 98, depthCm: 198, x: 5.4, y: 1.5, rotation: 0, icon: 'single_bed', variant: 'bed' },
          { id: 'desk-3', name: 'Oak Desk', category: 'Tables', widthCm: 140, depthCm: 70, x: 4.8, y: 3.9, rotation: 0, icon: 'desk', variant: 'desk' },
          { id: 'shelf-3', name: 'Bookshelf', category: 'Storage', widthCm: 110, depthCm: 38, x: 0.7, y: 3.2, rotation: 90, icon: 'shelves', variant: 'shelf' },
        ],
      },
    ],
  },
];

export function buildPlacedFromDetected(
  detected: { id: string; name: string; category: PlacedFurnitureItem['category']; widthCm: number; depthCm: number; included: boolean; icon: string }[],
  dims: RoomDimensions,
  presetBase: PlacedFurnitureItem[]
): PlacedFurnitureItem[] {
  const included = detected.filter((d) => d.included);
  const byId = new Map(presetBase.map((p) => [p.id, p]));

  return included.map((d, idx) => {
    const existing = byId.get(d.id);
    if (existing) {
      return {
        ...existing,
        name: d.name,
        widthCm: d.widthCm,
        depthCm: d.depthCm,
        x: Math.min(Math.max(existing.x, 0.6), dims.width - 0.6),
        y: Math.min(Math.max(existing.y, 0.6), dims.length - 0.6),
      };
    }
    const variantMap: Record<string, PlacedFurnitureItem['variant']> = {
      Seating: 'chair',
      Tables: 'table',
      Beds: 'bed',
      Storage: 'shelf',
      Decor: 'plant',
    };
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    return {
      id: d.id,
      name: d.name,
      category: d.category,
      widthCm: d.widthCm,
      depthCm: d.depthCm,
      x: Math.min(dims.width - 0.7, 1.1 + col * 1.6),
      y: Math.min(dims.length - 0.7, 1.0 + row * 1.1),
      rotation: 0,
      icon: d.icon,
      variant: variantMap[d.category] ?? 'chair',
    };
  });
}
