/* Novus hiring · job openings + AI CV pre-screening + demo applicant store
   - Jobs are SAMPLE openings written for a forwarder / customs broker.
   - The screening runs in the browser on the CV text. It scores four things
     the Novus team asked for: skills, experience, degree (and license) and
     achievements, then gives a plain recommendation (strong / possible / low).
   - It never looks at age, gender, civil status, religion, photo or address.
   - Demo storage: this browser only (localStorage). The live version keeps
     applications in Novus's private database and can use Claude to read CVs. */
(function (root) {
  'use strict';

  var PLACE = 'Escolta, Binondo, Manila';
  var JOBS = [
    {
      id: 'cb', title: 'Licensed Customs Broker', team: 'Customs brokerage', type: 'Full-time', place: PLACE, posted: 3,
      summary: 'Handle import and export entries from documents to release, and be the customs expert our clients call.',
      duties: ['Check documents and prepare import and export entries', 'Classify goods and compute duties and taxes', 'Lodge entries with the Bureau of Customs and follow them to release', 'Handle PEZA, perishable and special cargo permits', 'Explain customs steps to clients in plain words'],
      need: ['Licensed Customs Broker (PRC)', 'Bachelor’s degree in Customs Administration', 'At least 2 years in customs brokerage'],
      nice: ['PEZA or perishable cargo experience', 'Experience training junior staff'],
      years: 2, degree: { min: 3, fields: ['customs administration', 'customs admin'] },
      license: { label: 'Licensed Customs Broker', keys: ['licensed customs broker', 'customs broker license', 'customs broker licensure', 'lcb', 'prc license'] },
      skills: [
        ['Import entry and lodgement with BOC', ['import entry', 'lodgement', 'lodging', 'lodged', 'bureau of customs', 'boc', 'e2m', 'formal entry', 'entry processing']],
        ['Tariff classification', ['tariff', 'ahtn', 'hs code', 'classification']],
        ['Duties, taxes and valuation', ['valuation', 'duties', 'taxes', 'duty', 'assessment']],
        ['PEZA and special cargo', ['peza', 'perishable', 'fda', 'bai', 'import permit', 'permits']],
        ['Client coordination', ['client', 'consignee', 'importer', 'customer']]
      ]
    },
    {
      id: 'docs', title: 'Import and Export Documentation Specialist', team: 'Operations', type: 'Full-time', place: PLACE, posted: 6,
      summary: 'Keep every shipment’s papers complete and correct, so cargo moves without delays.',
      duties: ['Prepare and check bills of lading, airway bills, invoices and packing lists', 'Track missing documents with clients and shipping lines', 'Encode shipment details accurately', 'File and organise shipment records'],
      need: ['Bachelor’s degree (Customs Administration, Business or related)', 'At least 1 year with shipping or trade documents', 'Strong eye for detail and good with Excel'],
      nice: ['Freight forwarding or customs brokerage background', 'Certificate of origin experience'],
      years: 1, degree: { min: 3, fields: ['customs administration', 'customs admin', 'business administration', 'bsba', 'logistics', 'international trade', 'accountancy', 'management'] },
      skills: [
        ['Bills of lading and airway bills', ['bill of lading', 'bills of lading', 'b/l', 'hbl', 'mbl', 'airway bill', 'awb']],
        ['Invoices and packing lists', ['commercial invoice', 'invoice', 'packing list']],
        ['Excel and accurate encoding', ['excel', 'encoding', 'data entry', 'spreadsheet']],
        ['Shipping line and client follow-up', ['shipping line', 'shipping lines', 'carrier', 'follow-up', 'follow up', 'coordinat']],
        ['Trade documents knowledge', ['certificate of origin', 'import permit', 'shipping documents', 'trade documents', 'export documents', 'import documents']]
      ]
    },
    {
      id: 'seaops', title: 'Sea Freight Operations Supervisor (NVOCC)', team: 'Operations', type: 'Full-time', place: PLACE, posted: 9,
      summary: 'Lead the team that books, consolidates and monitors our FCL and LCL sea shipments.',
      duties: ['Supervise sea freight coordinators', 'Book space and manage carriers and shipping lines', 'Plan LCL consolidation at the warehouse', 'Watch free time, demurrage and detention', 'Send clear shipment updates to clients'],
      need: ['At least 4 years in sea freight operations', 'Hands-on FCL and LCL experience', 'Has led a team'],
      nice: ['NVOCC background', 'Degree in Marine Transportation, Logistics or Business'],
      years: 4, degree: { min: 3, fields: ['marine transportation', 'logistics', 'business', 'customs administration', 'supply chain', 'management'] },
      skills: [
        ['FCL and LCL operations', ['fcl', 'lcl', 'full container', 'less than container']],
        ['Booking and shipping lines', ['booking', 'shipping line', 'shipping lines', 'carrier', 'space allocation']],
        ['Consolidation and warehouse', ['consolidation', 'cfs', 'warehouse', 'stuffing']],
        ['Team supervision', ['supervis', 'led a team', 'team leader', 'managed a team', 'team of', 'headed']],
        ['Free time, demurrage and detention', ['demurrage', 'detention', 'free time', 'storage charges']]
      ]
    },
    {
      id: 'sales', title: 'Account Executive, Freight Sales', team: 'Sales', type: 'Full-time', place: PLACE, posted: 2,
      summary: 'Win and grow importer and exporter accounts for sea, air, customs and trucking.',
      duties: ['Find and meet new importers and exporters', 'Prepare quotations with the operations team', 'Keep a clean pipeline and follow up quotes', 'Grow existing accounts'],
      need: ['At least 2 years in business-to-business sales', 'Has handled quotations and negotiations', 'Freight or logistics knowledge'],
      nice: ['Track record of hitting targets', 'Experience with a CRM'],
      years: 2, degree: { min: 3, fields: [] },
      skills: [
        ['Business-to-business sales', ['b2b', 'business-to-business', 'corporate accounts', 'key accounts', 'account management', 'accounts']],
        ['Quotations and negotiation', ['quotation', 'quotations', 'quote', 'negotiat', 'rate']],
        ['Finding new clients', ['new accounts', 'new clients', 'prospect', 'lead generation', 'cold call', 'acquisition', 'business development']],
        ['Pipeline and CRM', ['crm', 'pipeline', 'hubspot', 'salesforce', 'zoho']],
        ['Freight and logistics knowledge', ['freight', 'logistics', 'forwarding', 'shipping', 'customs']]
      ]
    },
    {
      id: 'liaison', title: 'Customs Liaison and Processor (Port of Manila and MICP)', team: 'Customs brokerage', type: 'Full-time', place: 'Port of Manila, MICP and ' + PLACE, posted: 4,
      summary: 'Be Novus at the port: follow entries through BOC and get cargo released on time.',
      duties: ['Follow up entries and payments at BOC', 'Process release papers and gate passes', 'Coordinate with arrastre, shipping lines and truckers', 'Report status to the office the same day'],
      need: ['At least 1 year as a customs processor or liaison', 'Knows the Port of Manila and MICP', 'College level or higher'],
      nice: ['Valid driver’s license', 'Customs Administration studies'],
      years: 1, degree: { min: 2, fields: [] },
      skills: [
        ['BOC processing and follow-up', ['boc', 'bureau of customs', 'processor', 'processing', 'liaison']],
        ['Port of Manila and MICP', ['port of manila', 'micp', 'south harbor', 'north harbor', 'port area']],
        ['Release and gate pass', ['release', 'releasing', 'gate pass', 'arrastre']],
        ['Same-day reporting', ['report', 'update', 'coordinat']]
      ]
    },
    {
      id: 'dispatch', title: 'Trucking Dispatcher', team: 'Trucking', type: 'Full-time', place: PLACE, posted: 12,
      summary: 'Plan the day’s trucks and keep every delivery on time across Metro Manila and Luzon.',
      duties: ['Assign trucks and drivers to each job', 'Plan routes and watch trucks on GPS', 'Update clients on pick-up and delivery', 'Keep trip records and fuel logs'],
      need: ['At least 2 years as a dispatcher', 'Trucking, container or delivery background', 'College level or higher'],
      nice: ['Wing van or container haulage experience', 'Knows Metro Manila and Luzon routes'],
      years: 2, degree: { min: 2, fields: [] },
      skills: [
        ['Dispatch and scheduling', ['dispatch', 'scheduling', 'schedule', 'assign']],
        ['GPS and fleet monitoring', ['gps', 'fleet', 'monitoring', 'tracking']],
        ['Route planning', ['route', 'routes', 'routing']],
        ['Driver coordination', ['driver', 'drivers', 'helpers']],
        ['Trucking and haulage', ['trucking', 'wing van', 'haulage', 'container', 'delivery', 'deliveries', 'trucks']]
      ]
    }
  ];

  var INDUSTRY = ['freight', 'forwarding', 'forwarder', 'logistics', 'customs', 'brokerage', 'shipping', 'cargo', 'port', 'nvocc', 'trucking', 'courier', 'import', 'export', 'warehouse', 'delivery'];
  var ACH = [/\d+(\.\d+)?\s?%/, /₱\s?\d|php\s?\d|\b\d+(\.\d+)?\s?(m|million|k)\b/, /\b(award|awarded|awardee|employee of the|top \d|top performer|best|recogni[sz]ed|honou?r|dean'?s list|cum laude|magna|summa|rank(ed)?\s?\d|placer)\b/,
    /\b(increased|grew|reduced|cut|saved|improved|achieved|exceeded|hit|landed|won|closed|promoted|trained|zero)\b/];

  function norm(t) { return ' ' + String(t || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^\w₱%'+/\-.\s]/g, ' ').replace(/\s+/g, ' ') + ' '; }
  function has(n, k) {
    if (k.length <= 4 || /^[a-z]+$/.test(k) === false) {
      // short words and phrases with symbols: match on word edges
      var re = new RegExp('(^|[^a-z0-9])' + k.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&') + '([^a-z0-9]|$)');
      return re.test(n);
    }
    return n.indexOf(k) > -1;
  }

  function degreeLevel(n) {
    if (/\b(master|mba|m\.s\.|ms in|msc|doctor|phd)\b/.test(n)) return { lvl: 4, label: 'Master’s degree' };
    if (/\b(bachelor|bachelor's|b\.s\.|bs in|bs |bsba|bsa|ab |a\.b\.|bsc|college graduate|graduated)\b/.test(n) && !/\b(undergraduate|college level|units? in)\b/.test(n)) return { lvl: 3, label: 'Bachelor’s degree' };
    if (/\b(college level|undergraduate|associate degree|associate in|vocational|tesda|units? in|2-year|two-year)\b/.test(n)) return { lvl: 2, label: 'College level' };
    if (/\b(high school|senior high|shs|secondary)\b/.test(n)) return { lvl: 1, label: 'High school' };
    return { lvl: 0, label: 'Not stated' };
  }

  function yearsOf(raw) {
    var now = new Date().getFullYear(), t = String(raw || '').toLowerCase(), spans = [], m;
    var re = /((?:19|20)\d{2})\s*(?:-|–|—|to)\s*((?:19|20)\d{2}|present|current|now|today)/g;
    while ((m = re.exec(t))) {
      var a = +m[1], b = /\d/.test(m[2]) ? +m[2] : now;
      if (b >= a && a > 1970 && b <= now) spans.push([a, Math.max(b, a + 0.25)]);
    }
    spans.sort(function (x, y) { return x[0] - y[0]; });
    var tot = 0, cur = null;
    spans.forEach(function (s) { if (!cur || s[0] > cur[1]) { if (cur) tot += cur[1] - cur[0]; cur = s.slice(); } else cur[1] = Math.max(cur[1], s[1]); });
    if (cur) tot += cur[1] - cur[0];
    var stated = 0, re2 = /(\d{1,2})\+?\s*(?:years?|yrs?)(?:\s+of)?\s+(?:\w+\s+){0,3}experience/g;
    while ((m = re2.exec(t))) stated = Math.max(stated, +m[1]);
    var mo = /(\d{1,2})\s*months?/.exec(t);
    var y = Math.max(tot, stated);
    if (!y && mo) y = Math.min(+mo[1], 11) / 12;
    return Math.round(y * 10) / 10;
  }

  function achievements(raw) {
    var out = [];
    String(raw || '').split(/\n|•|·|•|;/).forEach(function (line) {
      var l = line.trim(); if (l.length < 12 || l.length > 220) return;
      var lo = l.toLowerCase(), hits = 0;
      ACH.forEach(function (r) { if (r.test(lo)) hits++; });
      if (hits >= 2 || (hits === 1 && /\d/.test(lo) && /(increase|grew|reduce|cut|saved|improv|achiev|exceed|landed|won|closed|cleared|handled|zero|award|top|rank|promot|trained)/.test(lo))) out.push(l.replace(/^[-*–\s]+/, ''));
    });
    return out.slice(0, 6);
  }

  function jobById(id) { for (var i = 0; i < JOBS.length; i++) if (JOBS[i].id === id) return JOBS[i]; return null; }

  /* score one CV text against one job: returns 0-100 per area + overall + plain advice */
  function scoreFor(text, job) {
    var n = norm(text);
    var matched = [], missing = [];
    job.skills.forEach(function (s) { (s[1].some(function (k) { return has(n, k); }) ? matched : missing).push(s[0]); });
    var skills = Math.round(matched.length / job.skills.length * 100);

    var yrs = yearsOf(text), rel = INDUSTRY.filter(function (k) { return has(n, k); }).length;
    var relF = rel >= 3 ? 1 : rel >= 1 ? 0.75 : 0.45;
    var experience = Math.round(Math.min(1, job.years ? yrs / job.years : 1) * relF * 100);

    var dg = degreeLevel(n), fieldOk = !job.degree.fields.length || job.degree.fields.some(function (k) { return has(n, k); });
    var edu = dg.lvl >= job.degree.min ? (fieldOk ? 1 : 0.75) : dg.lvl === job.degree.min - 1 ? 0.45 : dg.lvl ? 0.2 : 0.1;
    var lic = null;
    if (job.license) { lic = job.license.keys.some(function (k) { return has(n, k); }); if (!lic) edu = Math.min(edu, 0.35); }
    var education = Math.round(edu * 100);

    var ach = achievements(text), achievementsScore = Math.min(100, Math.round(ach.length / 4 * 100));

    var overall = Math.round(skills * 0.35 + experience * 0.25 + education * 0.15 + achievementsScore * 0.25);
    if (job.license && !lic) overall = Math.min(overall, 45);   // the license is required by law for this role

    var strengths = [], gaps = [];
    if (matched.length) strengths.push('Has ' + matched.length + ' of ' + job.skills.length + ' key skills: ' + matched.slice(0, 3).join('; '));
    if (yrs >= job.years && relF >= 0.75) strengths.push(Math.round(yrs) + ' years of related experience (needs ' + job.years + ')');
    if (dg.lvl >= job.degree.min && fieldOk) strengths.push(dg.label + (job.degree.fields.length ? ' in a related field' : ''));
    if (job.license && lic) strengths.push(job.license.label + ' license found');
    if (ach.length) strengths.push(ach.length + ' measurable achievement' + (ach.length > 1 ? 's' : ''));
    if (job.license && !lic) gaps.push('No ' + job.license.label + ' license found. It is required for this role.');
    if (yrs < job.years) gaps.push((yrs >= 1 ? 'About ' + Math.round(yrs) + ' year' + (Math.round(yrs) === 1 ? '' : 's') + ' of' : yrs ? 'Less than 1 year of' : 'No clear') + ' experience found; the role needs ' + job.years + '.');
    else if (relF < 0.75) gaps.push('Experience is outside freight, customs or logistics.');
    if (dg.lvl < job.degree.min) gaps.push('Education found: ' + dg.label.toLowerCase() + '. The role asks for ' + (job.degree.min >= 3 ? 'a bachelor’s degree' : 'college level') + '.');
    else if (!fieldOk) gaps.push('Degree is not in a field the role prefers.');
    missing.slice(0, 2).forEach(function (m) { gaps.push('Not found in CV: ' + m + '.'); });
    if (!ach.length) gaps.push('No measurable achievements listed.');

    return { job: job.id, overall: overall, parts: { skills: skills, experience: experience, education: education, achievements: achievementsScore },
      years: yrs, degree: dg.label, license: lic, matched: matched, missing: missing, achievements: ach, strengths: strengths, gaps: gaps };
  }

  function band(score) { return score >= 75 ? 'strong' : score >= 50 ? 'possible' : 'low'; }
  var BAND = { strong: 'Strong fit', possible: 'Possible fit', low: 'Low fit' };

  /* full screening: the applied job + the best other opening */
  function screen(text, jobId) {
    var job = jobById(jobId) || JOBS[0], r = scoreFor(text, job), best = null;
    JOBS.forEach(function (j) { if (j.id === job.id) return; var s = scoreFor(text, j); if (!best || s.overall > best.overall) best = s; });
    r.band = band(r.overall);
    r.alt = best && best.overall >= 50 && best.overall >= r.overall + 12 ? { job: best.job, title: jobById(best.job).title, overall: best.overall } : null;
    var gap0 = r.gaps[0] || 'Their most recent role.';
    if (r.band === 'strong') {
      r.verdict = 'Strong fit. Invite to an interview.';
      r.advice = 'Call within 2 days: good candidates for this role get other offers fast.' + (r.gaps.length ? ' Check in the interview: ' + gap0 : '');
    } else if (r.band === 'possible') {
      r.verdict = 'Possible fit. Do a short phone screen first.';
      r.advice = 'Check in the call: ' + gap0 + (r.alt ? ' Also consider them for ' + r.alt.title + ' (' + r.alt.overall + ').' : '');
    } else {
      r.verdict = r.alt ? 'Low fit for this role, but a better fit for ' + r.alt.title + '.' : 'Low fit for this role.';
      r.advice = r.alt ? 'Move the application to ' + r.alt.title + ' (' + r.alt.overall + ' fit) and screen it there.' : 'Send a polite thank-you and keep the CV on file for future openings.';
    }
    r.bandLabel = BAND[r.band];
    return r;
  }

  /* ---------- sample applicants (fictional people, for the demo) ---------- */
  var SAMPLES = [
    { id: 's1', name: 'Maria Santos', email: 'maria.santos@example.com', phone: '0917 555 0101', job: 'cb', days: 1, cv:
      'MARIA SANTOS\nLicensed Customs Broker (PRC License No. 0001234, 2019)\n\nEXPERIENCE\nSenior Customs Broker, Harborline Customs Brokerage, Manila | 2019 – Present\n• Prepare and lodge formal import entries with the Bureau of Customs through E2M\n• Tariff classification under AHTN and computation of duties and taxes; customs valuation reviews\n• Handle PEZA locators and perishable cargo with FDA and BAI import permits\n• Main contact for 40 importer clients and consignees\n• Cleared 1,200+ import entries a year with 98% accepted on first lodgement\n• Reduced average clearance time from 4 days to 2.5 days by pre-checking documents\n• Trained 3 junior processors, two were promoted\n\nEDUCATION\nBachelor of Science in Customs Administration, PMI Colleges, 2018\nCustoms Broker Licensure Examination 2019, ranked 8th placer' },
    { id: 's2', name: 'Paolo Reyes', email: 'paolo.reyes@example.com', phone: '0918 555 0102', job: 'cb', days: 2, cv:
      'PAOLO REYES\nCustoms Administration graduate, reviewing for the Customs Broker board exam\n\nEDUCATION\nBachelor of Science in Customs Administration, Philippine Maritime Institute, 2025\n\nON-THE-JOB TRAINING\nOJT Trainee, Pacific Gate Freight Forwarding | 3 months, 2024\n• Encoded commercial invoices and packing lists in Excel\n• Filed bills of lading and helped follow up shipping documents with shipping lines\n\nSKILLS\nMS Excel, document filing, basic tariff classification (school project)' },
    { id: 's3', name: 'Angela Cruz', email: 'angela.cruz@example.com', phone: '0919 555 0103', job: 'docs', days: 1, cv:
      'ANGELA CRUZ\nDocumentation Specialist\n\nWORK EXPERIENCE\nImport/Export Documentation Staff, Bayview Freight Forwarders Inc. | 2022 – Present\n• Prepare and check bills of lading (HBL/MBL), airway bills, commercial invoices and packing lists\n• Process certificates of origin and import permits for client shipments\n• Daily follow-up with shipping lines and clients on missing shipping documents\n• Data entry of 30+ shipments a day in Excel and the company system\n• Zero documentation errors for 18 straight months, recognized as Employee of the Quarter\n• Trained 4 new documentation staff\n\nEDUCATION\nBachelor of Science in Business Administration, major in Operations Management, University of Santo Tomas, 2021' },
    { id: 's4', name: 'Jerome Villanueva', email: 'jerome.v@example.com', phone: '0920 555 0104', job: 'seaops', days: 3, cv:
      'JEROME VILLANUEVA\nSea Freight Operations\n\nOperations Supervisor, Oceanic Consolidators (NVOCC), Manila | 2020 – Present\n• Supervise a team of 6 sea freight coordinators handling FCL and LCL\n• Booking and space allocation with 9 shipping lines and carriers\n• Plan weekly LCL consolidation and stuffing at our CFS warehouse\n• Monitor free time, demurrage and detention for 300+ containers a month\n• Cut demurrage charges by 35% in one year\nSea Freight Coordinator, Archipelago Logistics | 2016 – 2020\n• FCL bookings and shipment monitoring for export accounts\n\nEDUCATION\nBS Marine Transportation, Maritime Academy of Asia and the Pacific, 2015' },
    { id: 's5', name: 'Kristine Lim', email: 'kristine.lim@example.com', phone: '0921 555 0105', job: 'sales', days: 0, cv:
      'KRISTINE LIM\nAccount Executive, Logistics\n\nAccount Executive, TransAsia Freight & Logistics | 2021 – Present\n• B2B sales of sea freight, air freight and customs brokerage to importers and exporters\n• Prepare quotations and negotiate rates with operations\n• Prospecting and cold calls; landed 18 new corporate accounts in 2025\n• Achieved 130% of annual sales quota, ₱12M in new revenue\n• Keep the pipeline in HubSpot CRM\nSales Associate, Metro Office Supplies | 2019 – 2021\n• Key accounts for corporate clients\n\nEDUCATION\nBachelor of Science in Marketing Management, De La Salle University, 2019\nAwards: Top performer, Q3 2024' },
    { id: 's6', name: 'Mark Dela Paz', email: 'mark.delapaz@example.com', phone: '0922 555 0106', job: 'sales', days: 4, cv:
      'MARK DELA PAZ\n\nSales Associate, SM Department Store (Appliances) | 2023 – 2025\n• Assisted walk-in customers and explained product features\n• Handled cash register and stock counts\n\nEDUCATION\nSenior High School, ABM strand, Manila Science High School, 2022\n\nSKILLS\nCustomer service, friendly, hardworking' },
    { id: 's7', name: 'Jasmine Ramos', email: 'jasmine.ramos@example.com', phone: '0923 555 0107', job: 'docs', days: 5, cv:
      'JASMINE RAMOS\n\nAdmin Assistant, Golden Lotus Trading Corp. | 2024 – Present\n• Prepare commercial invoices and packing lists for export orders\n• Data entry and monthly reports in Excel\n• Coordinate with suppliers and the company’s forwarder on shipping documents\n\nEDUCATION\nBachelor of Science in Accountancy, Far Eastern University, 2023' },
    { id: 's8', name: 'Ronald Garcia', email: 'ronald.garcia@example.com', phone: '0924 555 0108', job: 'liaison', days: 2, cv:
      'RONALD GARCIA\nCustoms Processor / Liaison\n\nCustoms Processor, Swiftlane Customs Brokerage | 2021 – Present\n• Follow up entries and payments at the Bureau of Customs, Port of Manila (South Harbor) and MICP\n• Process releasing papers, arrastre and gate pass for 25+ containers a week\n• Daily status report to the office and coordination with truckers\n• Reduced released-but-not-pulled-out containers by 40% with same-day gate passes\n\nEDUCATION\nCollege level, Customs Administration (3 years), Philippine Maritime Institute\nValid professional driver’s license' },
    { id: 's9', name: 'Edwin Bautista', email: 'edwin.bautista@example.com', phone: '0925 555 0109', job: 'dispatch', days: 6, cv:
      'EDWIN BAUTISTA\n\nDispatcher, QuickRoute Courier Services | 2022 – Present\n• Daily scheduling and dispatch of 15 delivery vans and their drivers\n• GPS monitoring of the fleet and route planning around Metro Manila\n• Keep trip records and update customers on deliveries\n\nEDUCATION\nCollege level, BS Industrial Technology, Technological University of the Philippines' },
    { id: 's10', name: 'Carla Mendoza', email: 'carla.mendoza@example.com', phone: '0926 555 0110', job: 'seaops', days: 7, cv:
      'CARLA MENDOZA\n\nSea Freight Coordinator, Pacific Bridge Logistics | 2023 – Present\n• FCL bookings with shipping lines for export clients\n• Shipment monitoring and updates to clients\n• Handled LCL consolidation bookings for small exporters\n\nEDUCATION\nBachelor of Science in Business Administration, major in Logistics, Lyceum of the Philippines, 2022' }
  ];

  /* ---------- store (demo: this browser only) ---------- */
  var KEY = 'novus.applicants.v1', subs = [];
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
  function save(st) { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* storage blocked: fine */ } subs.forEach(function (f) { try { f(); } catch (e) { } }); }
  function all() {
    var st = load(), day = 864e5, now = Date.now(), list = [];
    SAMPLES.forEach(function (s) { list.push({ id: s.id, name: s.name, email: s.email, phone: s.phone, job: s.job, cv: s.cv, file: 'Sample CV', at: now - s.days * day - 3600e3 * (s.id.length + 2), sample: true }); });
    (st.added || []).forEach(function (a) { list.push(a); });
    var mv = st.moved || {};
    list.forEach(function (a) {
      if (mv[a.id]) a.job = mv[a.id];
      a.status = (st.status || {})[a.id] || 'new';
      a.r = screen(a.cv || '', a.job);
    });
    list.sort(function (x, y) { return y.r.overall - x.r.overall || y.at - x.at; });
    return list;
  }
  function add(a) {
    var st = load(); st.added = st.added || [];
    var rec = { id: 'a' + Date.now().toString(36), name: String(a.name).slice(0, 80), email: String(a.email).slice(0, 120), phone: String(a.phone || '').slice(0, 40),
      job: a.job, cv: String(a.cv || '').slice(0, 20000), file: String(a.file || 'CV').slice(0, 120), at: Date.now() };
    st.added.push(rec); st.added = st.added.slice(-40); save(st); return rec;
  }
  function setStatus(id, s) { var st = load(); st.status = st.status || {}; st.status[id] = s; save(st); }
  function move(id, job) { var st = load(); st.moved = st.moved || {}; st.moved[id] = job; save(st); }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) { } subs.forEach(function (f) { try { f(); } catch (e) { } }); }

  root.NovusHiring = { jobs: JOBS, job: jobById, screen: screen, scoreFor: scoreFor, band: band, BAND: BAND, samples: SAMPLES,
    all: all, add: add, setStatus: setStatus, move: move, reset: reset, onChange: function (f) { subs.push(f); } };
})(window);
