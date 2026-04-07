require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const bcrypt = require('bcryptjs');
const { getPool, query } = require('./connection');

async function seed() {
  const pool = getPool();
  console.log('Starting seed...');

  // Lead sources
  const sources = ['Meta Ads', 'Website', 'WhatsApp', 'Manual', 'Referral'];
  for (const s of sources) {
    await query('INSERT IGNORE INTO lead_sources (name) VALUES (?)', [s]);
  }
  console.log('Lead sources seeded.');

  // Lead statuses
  const defaultStatuses = [
    { name: 'New Lead', color: 'new', sort: 0 },
    { name: 'Contacted', color: 'contacted', sort: 1 },
    { name: 'Interested', color: 'interested', sort: 2 },
    { name: 'Not Interested', color: 'not-interested', sort: 3 },
    { name: 'HOT Client', color: 'hot', sort: 4 },
    { name: 'Visit Planned', color: 'visit-planned', sort: 5 },
    { name: 'Visit Done', color: 'visit-done', sort: 6 },
    { name: 'Booked', color: 'booked', sort: 7 },
  ];
  for (const s of defaultStatuses) {
    await query('INSERT IGNORE INTO lead_statuses (name, color, sort_order) VALUES (?,?,?)', [s.name, s.color, s.sort]);
  }
  console.log('Lead statuses seeded.');

  // Admin user
  const adminHash = await bcrypt.hash('Admin@123', 10);
  await query(
    'INSERT IGNORE INTO users (name, email, phone, password_hash, role, status) VALUES (?,?,?,?,?,?)',
    ['Super Admin', 'admin@recrm.com', '9000000000', adminHash, 'admin', 'active']
  );
  console.log('Admin user: admin@recrm.com / Admin@123');

  // Projects
  const projectData = [
    { name: 'Green Villa 2', slug: 'green-villa-2' },
    { name: 'Paradise Plaza', slug: 'paradise-plaza' },
    { name: 'Srishti Heights', slug: 'srishti-heights' },
    { name: 'Farmhouse', slug: 'farmhouse' },
    { name: 'Royal Paradise Plots', slug: 'royal-paradise-plots' },
  ];

  const projectIds = [];
  for (const p of projectData) {
    await query('INSERT IGNORE INTO projects (name, slug, status) VALUES (?,?,?)', [p.name, p.slug, 'active']);
    const row = await query('SELECT id FROM projects WHERE slug = ?', [p.slug]);
    projectIds.push(row[0].id);
  }
  console.log('Projects seeded:', projectIds);

  // Managers (one per project)
  const managerHash = await bcrypt.hash('Manager@123', 10);
  const managerNames = ['Rajesh Kumar', 'Priya Sharma', 'Amit Singh', 'Sunita Verma', 'Vikram Patel'];
  const managerIds = [];
  for (let i = 0; i < projectIds.length; i++) {
    const email = `manager${i+1}@recrm.com`;
    await query(
      'INSERT IGNORE INTO users (name, email, phone, password_hash, role, project_id, status) VALUES (?,?,?,?,?,?,?)',
      [managerNames[i], email, `900000000${i+1}`, managerHash, 'manager', projectIds[i], 'active']
    );
    const row = await query('SELECT id FROM users WHERE email = ?', [email]);
    managerIds.push(row[0].id);
    await query('UPDATE projects SET manager_id = ? WHERE id = ?', [row[0].id, projectIds[i]]);
  }
  console.log('Managers seeded. Login: manager1@recrm.com / Manager@123 (etc)');

  // Staff (2 per project)
  const staffHash = await bcrypt.hash('Staff@123', 10);
  const staffNames = [
    'Ravi Gupta', 'Neha Joshi', 'Mohan Rao', 'Anita Menon',
    'Suresh Nair', 'Kavya Iyer', 'Deepak Tiwari', 'Pooja Agarwal',
    'Harish Reddy', 'Shweta Pandey'
  ];
  const staffIds = [];
  for (let i = 0; i < staffNames.length; i++) {
    const projIdx = Math.floor(i / 2);
    const email = `staff${i+1}@recrm.com`;
    await query(
      'INSERT IGNORE INTO users (name, email, phone, password_hash, role, project_id, manager_id, status) VALUES (?,?,?,?,?,?,?,?)',
      [staffNames[i], email, `910000000${i+1}`, staffHash, 'staff', projectIds[projIdx], managerIds[projIdx], 'active']
    );
    const row = await query('SELECT id FROM users WHERE email = ?', [email]);
    staffIds.push(row[0].id);
  }
  console.log('Staff seeded. Login: staff1@recrm.com / Staff@123 (etc)');

  // Populate user_projects for managers and staff
  for (let i = 0; i < managerIds.length; i++) {
    await query('INSERT IGNORE INTO user_projects (user_id, project_id) VALUES (?,?)', [managerIds[i], projectIds[i]]);
  }
  for (let i = 0; i < staffIds.length; i++) {
    const projIdx = Math.floor(i / 2);
    await query('INSERT IGNORE INTO user_projects (user_id, project_id) VALUES (?,?)', [staffIds[i], projectIds[projIdx]]);
  }
  console.log('User-project assignments seeded.');

  // Custom fields per project
  const customFieldSets = [
    // Green Villa 2
    [
      { label: 'Villa Type', name: 'villa_type', type: 'text', options: null },
      { label: 'Configuration', name: 'configuration', type: 'select', options: '3 BHK,4 BHK' },
      { label: 'Budget Range', name: 'budget_range', type: 'text', options: null },
      { label: 'Site Visit Interest', name: 'site_visit_interest', type: 'select', options: 'Yes,No,Maybe' },
      { label: 'Registry / Loan Query', name: 'registry_loan_query', type: 'textarea', options: null },
    ],
    // Paradise Plaza
    [
      { label: 'Unit Type', name: 'unit_type', type: 'select', options: 'Studio,Shop' },
      { label: 'Studio Size', name: 'studio_size', type: 'text', options: null },
      { label: 'Studio Price', name: 'studio_price', type: 'number', options: null },
      { label: 'Rental Interest', name: 'rental_interest', type: 'select', options: 'Yes,No' },
      { label: 'Investment Purpose', name: 'investment_purpose', type: 'text', options: null },
    ],
    // Srishti Heights
    [
      { label: 'Property Requirement', name: 'property_requirement', type: 'text', options: null },
      { label: 'Configuration', name: 'configuration', type: 'select', options: '2 BHK,3 BHK' },
      { label: 'Budget Range', name: 'budget_range', type: 'text', options: null },
      { label: 'Floor Preference', name: 'floor_preference', type: 'text', options: null },
      { label: 'End Use / Investment', name: 'end_use', type: 'select', options: 'End Use,Investment' },
    ],
    // Farmhouse
    [
      { label: 'Plot Size', name: 'plot_size', type: 'select', options: '500 sq yd,1000 sq yd,Custom' },
      { label: 'Purpose', name: 'purpose', type: 'select', options: 'Personal Use,Weekend Use,Investment' },
      { label: 'Budget Range', name: 'budget_range', type: 'text', options: null },
      { label: 'Location Preference', name: 'location_preference', type: 'text', options: null },
    ],
    // Royal Paradise Plots
    [
      { label: 'Plot Size', name: 'plot_size', type: 'text', options: null },
      { label: 'Budget Range', name: 'budget_range', type: 'text', options: null },
      { label: 'Registry Query', name: 'registry_query', type: 'textarea', options: null },
      { label: 'Timeline to Buy', name: 'timeline_to_buy', type: 'select', options: 'Immediate,1-3 Months,3-6 Months,6+ Months' },
    ],
  ];

  for (let pi = 0; pi < projectIds.length; pi++) {
    for (let fi = 0; fi < customFieldSets[pi].length; fi++) {
      const f = customFieldSets[pi][fi];
      await query(
        'INSERT IGNORE INTO lead_custom_fields (project_id, field_label, field_name, field_type, options, sort_order, status) VALUES (?,?,?,?,?,?,?)',
        [projectIds[pi], f.label, f.name, f.type, f.options, fi, 'active']
      );
    }
  }
  console.log('Custom fields seeded.');

  // Sample leads (6 per project)
  const statuses = ['New Lead', 'Contacted', 'Interested', 'HOT Client', 'Visit Planned', 'Visit Done'];
  const sampleNames = [
    'Arun Mehta', 'Sunita Kapoor', 'Rajiv Bose', 'Meena Pillai',
    'Suresh Sinha', 'Geeta Malhotra', 'Prakash Jain', 'Rekha Desai',
    'Nitin Choudhary', 'Suman Trivedi', 'Hemant Tiwari', 'Lalita Nair',
    'Girish Pandey', 'Usha Reddy', 'Ashok Saxena', 'Poonam Gupta',
    'Dinesh Agarwal', 'Sarla Mishra', 'Vinod Patel', 'Madhu Sharma',
    'Ramesh Yadav', 'Kamla Bajaj', 'Krishnan Iyer', 'Asha Bansal',
    'Devendra Singh', 'Radha Prasad', 'Manoj Kumar', 'Anup Joshi',
    'Renu Tiwari', 'Suraj Verma'
  ];

  for (let i = 0; i < 30; i++) {
    const projIdx = Math.floor(i / 6);
    const projId = projectIds[projIdx];
    const assignedTo = staffIds[projIdx * 2 + (i % 2)];
    const status = statuses[i % statuses.length];
    const mobile = `98${String(10000000 + i).slice(1)}`;
    const daysAgo = Math.floor(Math.random() * 30);
    const followupDays = Math.floor(Math.random() * 7) - 2;
    const followupDate = new Date();
    followupDate.setDate(followupDate.getDate() + followupDays);

    const createdAt = new Date();
    createdAt.setDate(createdAt.getDate() - daysAgo);
    await query(
      'INSERT IGNORE INTO leads (full_name, mobile, project_id, source, assigned_to, status, next_followup_date, last_remark, city, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [
        sampleNames[i],
        mobile,
        projId,
        sources[i % sources.length],
        assignedTo,
        status,
        followupDate.toISOString().split('T')[0],
        'Initial inquiry noted.',
        ['Delhi', 'Mumbai', 'Noida', 'Gurugram', 'Pune'][i % 5],
        createdAt.toISOString()
      ]
    );
  }
  console.log('Sample leads seeded.');

  // Log activity for leads
  const leads = await query('SELECT id, assigned_to FROM leads');
  for (const l of leads) {
    await query(
      'INSERT IGNORE INTO lead_activity_logs (lead_id, user_id, action, description) VALUES (?,?,?,?)',
      [l.id, l.assigned_to, 'Lead Created', 'Lead created via seed data']
    );
  }
  console.log('Activity logs seeded.');

  console.log('\n=== SEED COMPLETE ===');
  console.log('Admin:    admin@recrm.com / Admin@123');
  console.log('Managers: manager1@recrm.com – manager5@recrm.com / Manager@123');
  console.log('Staff:    staff1@recrm.com – staff10@recrm.com / Staff@123');
}

module.exports = seed;

if (require.main === module) {
  seed().then(() => process.exit(0)).catch(err => { console.error('Seed error:', err); process.exit(1); });
}
