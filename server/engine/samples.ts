export interface SampleDatasetSpec {
  key: 'ecommerce' | 'healthcare' | 'iot_telemetry';
  name: string;
  fileName: string;
  description: string;
  rows: number;
  columns: number;
}

export const SAMPLE_DATASETS: SampleDatasetSpec[] = [
  {
    key: 'ecommerce',
    name: 'E-Commerce Order Ledger',
    fileName: 'ecommerce_orders_q4.csv',
    description:
      'Transactional order feed with missing unit prices, duplicate order IDs, negative quantities, malformed customer emails, mixed date formats, and extreme price spikes.',
    rows: 160,
    columns: 9,
  },
  {
    key: 'healthcare',
    name: 'Clinical Patient Triage',
    fileName: 'clinical_patient_triage.csv',
    description:
      'Patient intake records containing out-of-range vitals, impossible ages, inconsistent gender/department casing, sentinel -999 lab values, and duplicate patient visits.',
    rows: 140,
    columns: 9,
  },
  {
    key: 'iot_telemetry',
    name: 'Industrial IoT Sensor Stream',
    fileName: 'turbine_sensor_telemetry.csv',
    description:
      'Time-series equipment telemetry featuring frozen sensor runs, multivariate thermal-pressure anomalies, zero-variance status flags, and N/A dropout bursts.',
    rows: 180,
    columns: 8,
  },
];

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function buildSampleCsv(key: SampleDatasetSpec['key']): {
  fileName: string;
  csvContent: string;
} {
  if (key === 'ecommerce') {
    const rand = seededRandom(4201);
    const headers = [
      'order_id',
      'customer_email',
      'category',
      'quantity',
      'unit_price',
      'discount_pct',
      'order_date',
      'is_expedited',
      'region',
    ];
    const categories = ['Electronics', 'Apparel', 'Home Goods', 'Office'];
    const regions = ['North America', 'Europe', 'APAC', 'LATAM'];
    const rows: string[][] = [];

    for (let i = 1; i <= 155; i++) {
      const orderId = `ORD-${10000 + i}`;
      let email = `buyer${i}@commerce-mail.com`;
      let category = categories[Math.floor(rand() * categories.length)];
      let qty = String(1 + Math.floor(rand() * 6));
      let price = (22 + rand() * 195).toFixed(2);
      let discount = String(Math.floor(rand() * 21));
      const day = String(1 + Math.floor(rand() * 28)).padStart(2, '0');
      const month = String(10 + Math.floor(rand() * 3)).padStart(2, '0');
      let orderDate = `2026-${month}-${day}`;
      let expedited = rand() > 0.6 ? 'Yes' : 'No';
      const region = regions[Math.floor(rand() * regions.length)];

      // Inject realistic varied data quality defects
      if (i % 19 === 0) email = `invalid-email-${i}`;
      if (i % 23 === 0) email = '';
      if (i % 17 === 0) category = ` ${category.toLowerCase()} `;
      if (i % 29 === 0) category = category.toUpperCase();
      if (i === 34 || i === 91) qty = '-3';
      if (i === 52) qty = 'two';
      if (i % 21 === 0) price = 'N/A';
      if (i === 44 || i === 118) price = (3850 + rand() * 1400).toFixed(2);
      if (i === 77) discount = '145';
      if (i % 16 === 0) orderDate = `${month}/${day}/2026`;
      if (i === 103) orderDate = '2026-02-30';
      if (i % 25 === 0) expedited = rand() > 0.5 ? 'true' : '0';

      rows.push([
        orderId,
        email,
        category,
        qty,
        price,
        discount,
        orderDate,
        expedited,
        region,
      ]);
    }

    // Add 5 exact duplicate rows
    rows.splice(18, 0, [...rows[12]]);
    rows.splice(49, 0, [...rows[31]]);
    rows.splice(84, 0, [...rows[60]]);
    rows.splice(110, 0, [...rows[95]]);
    rows.splice(140, 0, [...rows[120]]);

    const csv = [headers, ...rows]
      .map((r) => r.map((v) => (v.includes(',') ? `"${v}"` : v)).join(','))
      .join('\n');
    return { fileName: 'ecommerce_orders_q4.csv', csvContent: csv };
  }

  if (key === 'healthcare') {
    const rand = seededRandom(8813);
    const headers = [
      'patient_id',
      'age',
      'department',
      'systolic_bp',
      'heart_rate',
      'glucose_mg_dl',
      'admission_date',
      'smoker',
      'contact_email',
    ];
    const depts = ['Cardiology', 'Neurology', 'Orthopedics', 'Oncology'];
    const rows: string[][] = [];

    for (let i = 1; i <= 136; i++) {
      const pid = `PT-${4000 + i}`;
      let age = String(22 + Math.floor(rand() * 58));
      let dept = depts[Math.floor(rand() * depts.length)];
      let bp = String(105 + Math.floor(rand() * 38));
      let hr = String(62 + Math.floor(rand() * 34));
      let glucose = String(82 + Math.floor(rand() * 48));
      const day = String(1 + Math.floor(rand() * 28)).padStart(2, '0');
      const month = String(1 + Math.floor(rand() * 11)).padStart(2, '0');
      let admDate = `2026-${month}-${day}`;
      let smoker = rand() > 0.72 ? 'Yes' : 'No';
      let email = `patient.${i}@clinic-portal.org`;

      if (i === 14 || i === 88) age = '-5';
      if (i === 61) age = '178';
      if (i % 18 === 0) age = '';
      if (i % 15 === 0) dept = ` ${dept.toLowerCase()}`;
      if (i === 33 || i === 104) bp = '295';
      if (i === 49 || i === 115) glucose = '-999';
      if (i === 72) hr = '245';
      if (i === 93) hr = 'unknown';
      if (i % 20 === 0) admDate = `${day}-${month}-2026`;
      if (i % 27 === 0) smoker = rand() > 0.5 ? 'true' : 'false';
      if (i % 24 === 0) email = `not_an_email_${i}`;

      rows.push([pid, age, dept, bp, hr, glucose, admDate, smoker, email]);
    }

    rows.splice(22, 0, [...rows[10]]);
    rows.splice(67, 0, [...rows[40]]);
    rows.splice(99, 0, [...rows[75]]);
    rows.splice(124, 0, [...rows[105]]);

    const csv = [headers, ...rows].map((r) => r.join(',')).join('\n');
    return { fileName: 'clinical_patient_triage.csv', csvContent: csv };
  }

  // IoT telemetry
  const rand = seededRandom(9927);
  const headers = [
    'reading_id',
    'turbine_zone',
    'temperature_c',
    'pressure_kpa',
    'vibration_mm_s',
    'rpm',
    'firmware_flag',
    'recorded_at',
  ];
  const zones = ['Zone-A', 'Zone-B', 'Zone-C'];
  const rows: string[][] = [];

  for (let i = 1; i <= 178; i++) {
    const rid = `TEL-${7000 + i}`;
    let zone = zones[i % zones.length];
    let temp = (64 + (rand() - 0.5) * 9).toFixed(2);
    let pressure = (210 + (rand() - 0.5) * 18).toFixed(2);
    let vib = (2.1 + (rand() - 0.5) * 0.9).toFixed(3);
    let rpm = String(Math.round(3100 + (rand() - 0.5) * 240));
    const firmware = 'FW_LOCKED_V4';
    const hour = String(i % 24).padStart(2, '0');
    const day = String(1 + Math.floor(i / 24)).padStart(2, '0');
    const recorded = `2026-11-${day} ${hour}:00:00`;

    // Frozen sensor run from row 50 to 58
    if (i >= 50 && i <= 58) {
      temp = '66.40';
      pressure = '212.10';
    }
    // Multivariate thermal-pressure anomaly
    if (i === 28 || i === 112 || i === 149) {
      temp = '128.75';
      pressure = '92.30';
      vib = '11.840';
    }
    if (i % 21 === 0) vib = 'NA';
    if (i % 26 === 0) zone = zone.toLowerCase();
    if (i === 85 || i === 160) rpm = '-999';

    rows.push([rid, zone, temp, pressure, vib, rpm, firmware, recorded]);
  }
  rows.splice(42, 0, [...rows[30]]);
  rows.splice(130, 0, [...rows[119]]);

  const csv = [headers, ...rows].map((r) => r.join(',')).join('\n');
  return { fileName: 'turbine_sensor_telemetry.csv', csvContent: csv };
}
