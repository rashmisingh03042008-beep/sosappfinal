import crypto from 'node:crypto';
import { encodeGeohash } from '../lib/geohash.js';
import { DEFAULT_SOS_TEMPLATE } from '../lib/messages.js';
import { getDataStore } from '../lib/store.js';
import { computeReportTtlEpochSeconds } from '../lib/timer.js';
import type { CommunityReport, TrustedContact, UserProfile } from '../types.js';

export async function runSeed(): Promise<void> {
  process.env.MOCK_MODE = process.env.MOCK_MODE || 'true';
  const store = getDataStore();
  const now = new Date();
  const nowIso = now.toISOString();

  const demoUserId = 'demo-user-ananya';
  const profile: UserProfile = {
    userId: demoUserId,
    name: 'Ananya Sharma',
    phone: '+919876543210',
    email: 'ananya@kavach.local',
    sosMessageTemplate: DEFAULT_SOS_TEMPLATE,
    disguiseMode: 'none',
    disguisePin: '2580',
    shakeToSos: false,
    darkMode: false,
    onboardingComplete: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await store.saveProfile(profile);

  const existingContacts = await store.listContacts(demoUserId);
  if (existingContacts.length === 0) {
    const contacts: TrustedContact[] = [
      {
        contactId: 'contact-meera',
        userId: demoUserId,
        name: 'Meera Sharma',
        phone: '+919811122233',
        relation: 'Mother',
        priority: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        contactId: 'contact-priya',
        userId: demoUserId,
        name: 'Priya Nair',
        phone: '+919822233344',
        relation: 'Roommate',
        priority: 2,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        contactId: 'contact-rohan',
        userId: demoUserId,
        name: 'Rohan Verma',
        phone: '+919833344455',
        relation: 'Brother',
        priority: 3,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];
    for (const c of contacts) {
      await store.saveContact(c);
    }
  }

  // Seed community safety clusters (>= 2 reports per cell so heat layer shows immediately)
  const seedPoints: Array<{
    lat: number;
    lng: number;
    category: CommunityReport['category'];
    note: string;
    daysAgo: number;
  }> = [
    // Bengaluru Indiranagar / 100ft Road & Metro corridor
    {
      lat: 12.9718,
      lng: 77.6412,
      category: 'poor_lighting',
      note: 'Streetlights out along service lane behind metro exit after 9 PM.',
      daysAgo: 2,
    },
    {
      lat: 12.9721,
      lng: 77.6419,
      category: 'poor_lighting',
      note: 'Dark stretch near the construction barricade, no pedestrian visibility.',
      daysAgo: 5,
    },
    {
      lat: 12.9715,
      lng: 77.6408,
      category: 'isolated',
      note: 'Shops close by 9:30 PM, very low foot traffic.',
      daysAgo: 9,
    },
    // Bengaluru MG Road / Trinity
    {
      lat: 12.9756,
      lng: 77.6066,
      category: 'harassment',
      note: 'Verbal harassment near bus bay late evening.',
      daysAgo: 1,
    },
    {
      lat: 12.9759,
      lng: 77.6071,
      category: 'harassment',
      note: 'Loitering near unlit underpass steps.',
      daysAgo: 4,
    },
    // New Delhi Connaught Place / Rajiv Chowk outer circle
    {
      lat: 28.6315,
      lng: 77.2167,
      category: 'poor_lighting',
      note: 'Subway passage lights flickering after 10 PM.',
      daysAgo: 3,
    },
    {
      lat: 28.6319,
      lng: 77.2173,
      category: 'isolated',
      note: 'Quiet service road behind Block K.',
      daysAgo: 6,
    },
    // Mumbai Bandra West
    {
      lat: 19.0596,
      lng: 72.8295,
      category: 'poor_lighting',
      note: 'Unlit corner near railway foot-over-bridge east exit.',
      daysAgo: 2,
    },
    {
      lat: 19.0601,
      lng: 72.8301,
      category: 'harassment',
      note: 'Repeated catcalling reported near auto stand.',
      daysAgo: 7,
    },
  ];

  const existingBengaluru = await store.queryReportsByGeohashes([
    encodeGeohash(12.9718, 77.6412, 5),
  ]);
  if (existingBengaluru.length === 0) {
    for (const pt of seedPoints) {
      const createdMs = now.getTime() - pt.daysAgo * 24 * 3600 * 1000;
      const report: CommunityReport = {
        reportId: crypto.randomUUID(),
        userId: `seed-user-${pt.daysAgo}`,
        geohash5: encodeGeohash(pt.lat, pt.lng, 5),
        lat: pt.lat,
        lng: pt.lng,
        category: pt.category,
        note: pt.note,
        createdAt: new Date(createdMs).toISOString(),
        expiresAt: computeReportTtlEpochSeconds(createdMs),
      };
      await store.saveReport(report);
    }
  }

  console.log('Kavach demo seed complete.');
  console.log('Demo User: Ananya Sharma (+919876543210 / ananya@kavach.local)');
  console.log('Trusted Contacts seeded: 3 (Meera Sharma, Priya Nair, Rohan Verma)');
  console.log('Community safety clusters seeded in Bengaluru, Delhi, and Mumbai.');
}

runSeed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
