/**
 * Pasig City, shown on the same site at /pasig (see src/cities.ts).
 * Same fields as portal.config.ts; what each means: src/config.ts.
 */
import { defineConfig } from './src/config';

export default defineConfig({
  id: 'pasig',
  kind: 'city',
  name: 'Pasig City',
  shortName: 'Pasig',
  operator: {
    name: 'Cowboy Bebop',
  },
  buildYourOwnStrip: false,
  map: { south: 14.533, north: 14.616, west: 121.055, east: 121.112 },
  scope: {
    offices: [],
    places: [
      {
        label: 'Pasig',
        q: 'Pasig',
        // Kept to Metro Manila, so a "Pasig" elsewhere in the country is not included.
        region: 'NCR',
      },
    ],
    districts: [],
    // Projects on the Pasig River in other cities can match "Pasig"; remove any here, with a reason.
    exclude: [],
  },
  // The city's 30 barangays. A project is placed in each one its title names.
  barangays: [
    'Bagong Ilog',
    'Bagong Katipunan',
    'Bambang',
    'Buting',
    'Caniogan',
    { name: 'Dela Paz', aliases: ['De la Paz', 'De La Paz', 'Delapaz'] },
    'Kalawaan',
    'Kapasigan',
    'Kapitolyo',
    'Malinao',
    'Manggahan',
    'Maybunga',
    'Oranbo',
    'Palatiw',
    'Pinagbuhatan',
    'Pineda',
    'Rosario',
    'Sagad',
    'San Antonio',
    'San Joaquin',
    'San Jose',
    'San Miguel',
    'San Nicolas',
    { name: 'Santa Cruz', aliases: ['Sta. Cruz', 'Sta Cruz'] },
    { name: 'Santa Lucia', aliases: ['Sta. Lucia', 'Sta Lucia'] },
    { name: 'Santa Rosa', aliases: ['Sta. Rosa', 'Sta Rosa'] },
    { name: 'Santo Tomas', aliases: ['Sto. Tomas', 'Sto Tomas'] },
    'Santolan',
    'Sumilang',
    'Ugong',
  ],
  reporting: {
    enabled: false,
  },
});
