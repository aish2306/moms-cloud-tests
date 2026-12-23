/**
 * The client test checklist as automatic tests: the same steps, in the same order, as the role tabs in
 * "MOMS 2.0 client test checklist.xlsx". `look: true` = safe where there are copies of real records: it saves nothing,
 * doesn't need the made-up records, and doesn't make the site try to save.
 */
import { expected, expectedMenu, pages, type Me } from './access';
import { day, Problem, type Tester } from './tester';

export interface Step {
  page: string;
  do: string;
  see: string;
  look?: boolean;
  /** Something only a person can judge, shown next to the result. */
  person?: string;
  run: (t: Tester) => Promise<void>;
}
const NO_ACCESS = 'The page says "Your account doesn\'t have access to this page."';
const refused = (what: string, path: string): Step => ({
  page: 'Pages that are not yours', do: `Open the address ${path}`, see: `${NO_ACCESS} You don't see any ${what}.`, look: true,
  run: async (t) => { await t.go(path); t.must(await t.outcome() !== 'opens', `The page opened, but this role shouldn't see any ${what}.`); },
});
const approver = (t: Tester) => t.me.full.includes('Management');

const Screener: Step[] = [
  { page: 'Donor Search', do: 'Type TST04821 in the search box.', see: 'Only donor TST04821 is listed.', run: (t) => t.findDonor('TST04821') },
  { page: 'Donor Search', do: 'Clear the search box. Under Advanced Search, type Alvarez in Last Name, then click Search.', see: 'Donor TST04821 is listed.', run: async (t) => {
    await t.menu('Donor Search');
    await t.fill(t.page.getByRole('textbox', { name: /^Search by Donor ID/ }), '', 'Search');
    await t.fill(t.page.getByLabel('Last Name', { exact: true }), 'Alvarez', 'Last Name');
    await t.click('Search');
    await t.until(async () => await t.rows.count() === 1 && await t.row('TST04821').count() === 1, 'The search didn\'t list only TST04821.');
  } },
  { page: 'Donor record', do: 'Open the record for TST04821.', see: 'The record opens with 10 tabs. The phone number is partly hidden and the email shows in full. There are no Management Approved or Disqualified buttons.', person: 'MMB to say whether emails should be partly hidden too.', run: async (t) => {
    await t.openDonor('TST04821');
    t.must(await t.page.getByRole('tab').count() === 10, 'The record doesn\'t have 10 tabs.');
    t.must(/•••-4821/.test(await t.main.innerText()), 'The phone number isn\'t partly hidden.');
    if (!approver(t)) await t.not(t.main.getByRole('button', { name: /^(Management Approved|Disqualified)$/ }), 'A Screener can see the Management Approved or Disqualified button.');
  } },
  { page: 'Donor record', do: 'Click Edit, change City to Fresno, then Save changes.', see: 'A "Donor details saved" message shows, and the Profile shows Fresno.', run: async (t) => {
    await t.openDonor('TST04821'); await t.click('Edit'); await t.fill(t.dialog.getByLabel('City'), 'Fresno', 'City'); await t.click('Save changes');
    await t.message('Donor details saved'); await t.see(t.main.getByText(/Fresno/), 'The Profile doesn\'t show the new city.');
  } },
  { page: 'Donor record: Notes', do: 'On the Notes tab, type a short test note, then click Save note.', see: 'A "Note saved" message shows, and the note is in the list.', run: async (t) => {
    await t.openDonor('TST04821'); await t.tab('Notes'); await t.fill(t.page.getByLabel('Add a note'), 'Automated checklist note', 'Add a note'); await t.click('Save note');
    await t.message('Note saved'); await t.see(t.main.locator('.mm-card').filter({ hasText: 'Automated checklist note' }), 'The note isn\'t in the list.');
  } },
  { page: 'Donor record: Deferrals', do: 'On the Deferrals tab, click Add deferral, type "Test deferral" as the reason, then Add deferral.', see: 'A "Deferral added" message shows, and the deferral is in the table.', run: async (t) => {
    await t.openDonor('TST04821'); await t.tab('Deferrals'); await t.click('Add deferral', t.main); await t.fill(t.dialog.getByLabel(/^Reason/), 'Test deferral', 'Reason'); await t.click('Add deferral', t.dialog);
    await t.message('Deferral added'); await t.see(t.main.getByText('Test deferral'), 'The deferral isn\'t in the table.');
  } },
  { page: 'Donor record: assignment', do: 'On the Profile tab, click Send to nurse, choose Morgan Boyd, then Send to nurse.', see: 'A "Sent to the nurse" message shows, and the donor is assigned to Morgan Boyd.', run: async (t) => {
    await t.openDonor('TST04821'); await t.click('Send to nurse', t.main); await t.dialog.locator('select').first().selectOption({ label: 'Morgan Boyd' }, { timeout: 8000 }).catch(() => { throw new Problem('Morgan Boyd isn\'t in the nurse list.'); });
    await t.click('Send to nurse', t.dialog); await t.message('Sent to the nurse'); await t.see(t.main.getByText('Morgan Boyd'), 'The donor isn\'t shown as assigned to Morgan Boyd.');
  } },
  { page: 'Donor record: Follow-ups', do: 'Open the Follow-ups tab and look through it.', see: 'It shows Nurse Approval, five Management Approvals (the 2-month checks), gifts and the cooler log.', person: 'MMB to say if this matches how they track them.', run: async (t) => {
    await t.openDonor('TST04821'); await t.tab('Follow-ups');
    for (const x of ['Nurse Approval', ...[1, 2, 3, 4, 5].map((n) => `Management Approval ${n}`), 'Gifts', 'Cooler log']) await t.see(t.main.getByText(x, { exact: true }), `The Follow-ups tab doesn't show "${x}".`);
  } },
  { page: 'Add Donor', do: 'Click Save Draft without filling anything in.', see: 'A "Fill in the required fields first" message shows, and nothing is saved.', run: async (t) => {
    await t.menu('Add Donor'); await t.click('Save Draft'); await t.message('Fill in the required fields first'); await t.noMessage('Donor added');
  } },
  { page: 'Add Donor', do: 'Fill in the boxes marked with a star with made-up details, then click Save Draft.', see: 'A "Donor added" message shows a new donor number, and Donor Follow-up opens.', run: async (t) => {
    await t.menu('Add Donor'); await t.fill(t.main.getByLabel("Baby's Date of Birth"), day(-40), "Baby's Date of Birth");
    for (const [k, v, n] of [['FirstName', 'Testa', 'First Name'], ['LastName', 'Sampleton', 'Last Name'], ['PaperDonorNumber', '8101', 'Paper Donor #'], ['HomePhone', '4155550101', 'Home Phone'], ['Address', '1 Test Way', 'Address']]) await t.fill(t.field(k), v, n);
    await t.click('Save Draft'); const m = await t.message('Donor added'); t.memory.donor = m.match(/TST\d+/)?.[0] ?? '';
    t.must(t.memory.donor, 'The message doesn\'t show the new donor number.'); await t.until(async () => /\/screening\/queue$/.test(t.page.url()), 'Donor Follow-up didn\'t open.');
  } },
  { page: 'Donor Search', do: 'Without refreshing the page, search for the new donor number.', see: 'The new donor is listed as "Phone screen in process".', run: async (t) => {
    t.must(t.memory.donor, 'There is no new donor to look for, because adding one didn\'t work.'); await t.findDonor(t.memory.donor);
    await t.see(t.row('Phone screen in process'), 'The new donor isn\'t listed as "Phone screen in process".');
  } },
  { page: 'Donor screening', do: 'Open TST04821 and its Screening tab, click + Start Screening, then Save Draft.', see: 'The screening opens. After saving, Donor Follow-up opens.', person: 'MMB to say if the sections match how they work.', run: async (t) => {
    await t.openDonor('TST04821'); await t.tab('Screening'); await t.click('+ Start Screening'); await t.until(async () => /\/screening$/.test(t.page.url()), 'The screening didn\'t open.'); await t.settle();
    await t.click('Save Draft'); await t.until(async () => /\/screening\/queue$/.test(t.page.url()), 'Donor Follow-up didn\'t open after saving.');
  } },
  { page: 'Donor Leads', do: 'On Nicole Bui\'s row, click the three dots, then "Log call — contacted".', see: 'A "Call logged" message shows, and the lead is now Contacted.', run: async (t) => {
    await t.menu('Donor Leads'); await t.dots(t.row('Nicole Bui'), /Log call — contacted/, 'Nicole Bui'); await t.message('Call logged'); await t.see(t.row(/Nicole Bui[\s\S]*Contacted/), 'The lead isn\'t shown as Contacted.');
  } },
  { page: 'Donor Leads', do: 'Click Amanda Reyes\'s row, then Convert to Donor.', see: 'A "Converted to donor" message shows, and the new donor record opens.', run: async (t) => {
    await t.menu('Donor Leads'); await t.row('Amanda Reyes').click({ timeout: 8000 }).catch(() => { throw new Problem('Amanda Reyes isn\'t in the list.'); }); await t.click('Convert to Donor');
    await t.message('Converted to donor'); await t.until(async () => /\/screening\/donors\/TST\d+$/.test(t.page.url()), 'The new donor record didn\'t open.');
  } },
  { page: 'Pending Follow-up', do: 'On TST04702\'s row, click the three dots, then Log contact. Add a short note, then click Log contact.', see: 'A "Contact logged" message shows.', run: async (t) => {
    await t.menu('Pending Follow-up'); await t.dots(t.row('TST04702'), 'Log contact', 'TST04702'); await t.fill(t.dialog.locator('textarea'), 'Automated checklist note', 'Note'); await t.click('Log contact', t.dialog); await t.message('Contact logged');
  } },
  { page: 'Donor Follow-up', do: 'Under My Drafts, click Resume on any draft.', see: 'That donor\'s screening opens.', run: async (t) => {
    await t.menu('Donor Follow-up'); await t.page.getByText('Resume', { exact: true }).first().click({ timeout: 8000 }).catch(() => { throw new Problem('There is no Resume button under My Drafts.'); });
    await t.until(async () => /\/screening\/donors\/TST\d+\/screening$/.test(t.page.url()), 'The screening didn\'t open.');
  } },
  { page: 'Wellness Checks', do: 'On TST04630\'s row, click the three dots, then Record check. Click Record follow-up.', see: 'A "Bi-monthly follow-up recorded" message shows.', run: async (t) => {
    await t.menu('Wellness Checks'); await t.dots(t.row('TST04630'), 'Record check', 'TST04630'); await t.click('Record follow-up', t.dialog); await t.message('Bi-monthly follow-up recorded');
  } },
  { page: 'Blood Test Reports', do: 'Click a TST04809 row, then Mark Reviewed.', see: 'A "Marked reviewed" message shows.', run: async (t) => {
    await t.menu('Blood Test Reports'); await t.row('TST04809').click({ timeout: 8000 }).catch(() => { throw new Problem('TST04809 isn\'t in the list.'); }); await t.click('Mark Reviewed'); await t.message('Marked reviewed');
  } },
  { page: 'Eligibility', do: 'Try the status buttons above the list (Eligible, Pending Items, Deferred).', see: 'The list changes to match each button.', run: async (t) => {
    await t.menu('Eligibility');
    for (const x of ['Eligible', 'Pending Items', 'Deferred']) await countButton(t, x);
  } },
  { page: 'Cooler Check-Out', do: 'Click an Available cooler, enter donor TST04790 and your initials, then click Check out.', see: 'A message says the cooler was sent to TST04790, and it shows as In Use.', run: async (t) => {
    await t.menu('Cooler Check-Out'); await t.row('Available').click({ timeout: 8000 }).catch(() => { throw new Problem('No cooler is Available.'); });
    await t.fill(t.page.getByLabel(/Donor/).last(), 'TST04790', 'Donor'); await t.fill(t.page.getByLabel(/nitials/).last(), 'TT', 'Initials'); await t.page.getByRole('button', { name: /^Check out/i }).last().click({ timeout: 8000 }).catch(() => { throw new Problem('Check out can\'t be clicked.'); });
    await t.message('sent to TST04790');
  } },
  refused('lab batches', '/lab/batches'), refused('packages', '/receiving/packages'),
];

/** A button such as "Waiting 5": clicking it should list that many rows (a page shows up to 20). */
async function countButton(t: Tester, name: string) {
  const b = t.main.getByRole('button', { name: new RegExp(`^${name} \\d+$`) }).first();
  await t.see(b, `There is no "${name}" button above the list.`);
  const n = Number((await b.innerText()).match(/\d+/)![0]); await b.click(); await t.settle();
  await t.until(async () => { const c = await t.rows.filter({ has: t.page.locator('td:nth-child(2)') }).count(); return n > 20 ? c >= 20 : c === n; }, `After clicking "${name}", the list doesn't have the number of rows the button says.`);
}

const Nurse: Step[] = [
  { page: 'Management Approval', do: 'Open Management Approval.', see: 'The donors waiting for a decision are listed, with the screener\'s recommendation.', run: async (t) => {
    await t.menu('Management Approval'); await t.see(t.row('TST04821'), 'TST04821 isn\'t in the list.'); await t.see(t.page.locator('table.mm-table thead').getByText('Recommendation'), 'The list has no Recommendation column.');
  } },
  { page: 'Management Approval', do: 'Click TST04821. In the panel, read the screener\'s flag and the details.', see: 'The panel shows the screener\'s flag and the decision buttons.', person: 'MMB to say if anything is missing for making a decision.', run: async (t) => {
    await t.menu('Management Approval'); await t.row('TST04821').click(); await t.see(t.main.getByText(/^Flag/), 'The panel doesn\'t show the screener\'s flag.');
    for (const b of ['Management Approved', 'Follow-up', 'Disqualified']) await t.see(t.main.getByRole('button', { name: b, exact: true }), `The panel has no "${b}" button.`);
  } },
  { page: 'Management Approval', do: 'With TST04821 selected, click Follow-up without typing a note.', see: 'You are asked for a note. Nothing changes.', run: async (t) => {
    await t.menu('Management Approval'); await t.row('TST04821').click(); await t.click('Follow-up', t.main); await t.see(t.main.getByText(/Add a decision note/), 'It didn\'t ask for a decision note.'); await t.see(t.row('TST04821'), 'TST04821 left the list.');
  } },
  { page: 'Management Approval', do: 'Type a short decision note, then click Follow-up.', see: 'A "Sent back for follow-up" message shows, and TST04821 leaves the list.', run: async (t) => {
    await t.menu('Management Approval'); await t.row('TST04821').click(); await t.fill(t.main.locator('textarea'), 'Automated checklist note', 'Decision note'); await t.click('Follow-up', t.main); await t.message('Sent back for follow-up');
    await t.until(async () => !await t.rows.filter({ hasText: 'TST04821' }).count(), 'TST04821 is still in the list.');
  } },
  { page: 'Management Approval', do: 'Click TST04754, then Management Approved.', see: 'A "Marked Management Approved" message shows, and TST04754 leaves the list.', run: async (t) => {
    await t.menu('Management Approval'); await t.row('TST04754').click({ timeout: 8000 }).catch(() => { throw new Problem('TST04754 isn\'t in the list.'); }); await t.click('Management Approved', t.main); await t.message('Marked Management Approved');
    await t.until(async () => !await t.rows.filter({ hasText: 'TST04754' }).count(), 'TST04754 is still in the list.');
  } },
  { page: 'Disqualification reasons', do: 'Open the record for TST04768, click Disqualified and read the list of reasons.', see: 'The list of reasons shows.', person: 'MMB to say if the reasons match the ones they use.', run: async (t) => {
    await t.openDonor('TST04768'); await t.click('Disqualified', t.main); await t.see(t.dialog.locator('select'), 'The window has no list of reasons.');
    t.must(await t.dialog.locator('select option').count() > 5, 'The list of reasons is nearly empty.'); await t.click('Cancel', t.dialog);
  } },
  { page: 'Donor record', do: 'On TST04768, click Disqualified, choose a reason, then click Disqualified.', see: 'You must choose a reason. A "Marked Disqualified" message then shows.', run: async (t) => {
    await t.openDonor('TST04768'); await t.click('Disqualified', t.main); const ok = t.dialog.getByRole('button', { name: 'Disqualified', exact: true });
    if (await ok.isEnabled()) { await ok.click(); await t.page.waitForTimeout(500); t.must(await t.dialog.count(), 'It accepted a disqualification with no reason.'); }
    await t.dialog.locator('select').first().selectOption({ index: 1 }); await ok.click({ timeout: 8000 }); await t.message('Marked Disqualified');
  } },
  { page: 'Donor record', do: 'Open the record for TST04790.', see: 'A "Management Approved" banner shows the approval date and who approved. It stays when you change tabs.', run: async (t) => {
    await t.openDonor('TST04790'); const banner = t.page.locator('.mm-approved-banner'); await t.see(banner, 'There is no Management Approved banner.'); t.must(/Approved .+ by /.test(await banner.innerText()), 'The banner doesn\'t show the date and who approved.');
    await t.tab('Donations'); await t.see(banner, 'The banner went away on another tab.');
  } },
  { page: 'Donor record: Notes', do: 'On the Notes tab, add a short test note, then click Save note.', see: 'A "Note saved" message shows, and the note is in the list.', run: async (t) => {
    await t.openDonor('TST04790'); await t.tab('Notes'); await t.fill(t.page.getByLabel('Add a note'), 'Automated checklist note', 'Add a note'); await t.click('Save note'); await t.message('Note saved'); await t.see(t.main.locator('.mm-card').filter({ hasText: 'Automated checklist note' }), 'The note isn\'t in the list.');
  } },
  refused('lab batches', '/lab/batches'), refused('packages', '/receiving/packages'),
];

async function fillPackage(t: Tester) {
  await t.go('/receiving/packages/new');
  for (const [k, v, n] of [['DonorNumber', 'TST04790', 'Donor number'], ['CoolerNumber', '12', 'Cooler number'], ['ExpressionDateFrom', day(-10), 'Expressed from'], ['ExpressionDateTo', day(-2), 'Expressed to'], ['NumberOfOuncesInit', '20', 'Ounces']]) await t.fill(t.field(k), v, n);
  await t.pick('MilkGrade', /Mature$/, 'Milk grade');
}
const Receiver: Step[] = [
  { page: 'Home', do: 'Look at the numbers on the Home page.', see: 'You see Received today, Expiring within 30 days, In quarantine, Waiting and Coolers out.', look: true, run: async (t) => {
    await t.go('/'); for (const x of [/^Received today$/i, /^Expiring within 30 days$/i, /^In quarantine$/i, /^Waiting/i, /^Coolers out$/i]) await t.see(t.main.getByText(x), `Home doesn't show "${x.source.replace(/[\^$]/g, '')}".`);
  } },
  { page: 'Package Search', do: 'Type TST04790 in the search box.', see: 'Only that donor\'s packages are listed.', run: async (t) => {
    await t.menu('Package Search'); await t.fill(t.page.getByRole('textbox', { name: /^Search by package/ }), 'TST04790', 'Search');
    await t.until(async () => { const n = await t.rows.count(); return n > 0 && await t.rows.filter({ hasText: 'TST04790' }).count() === n; }, 'The list shows other donors\' packages, or none.');
  } },
  { page: 'Package Search', do: 'Try the status buttons above the list (Ready to use, Waiting, Disposed).', see: 'The list changes to match each button.', run: async (t) => { await t.menu('Package Search'); for (const x of ['Ready to use', 'Waiting', 'Disposed']) await countButton(t, x); } },
  { page: 'Package Search', do: 'On any package, click the three dots, then "Move to another location". Choose a location and click Move.', see: 'The package shows its new location.', run: async (t) => {
    await t.menu('Package Search'); const id = (await t.row('FRZ-A1').locator('td').first().innerText()).trim(); await t.dots(t.row(id), 'Move to another location', 'the package'); await t.dialog.getByLabel('Move to').selectOption('FRZ-B1', { timeout: 8000 }).catch(() => { throw new Problem('The location isn\'t in the list.'); });
    await t.click('Move', t.dialog); await t.message('Package moved'); await t.until(async () => (await t.row(id).innerText()).includes('FRZ-B1'), 'The package doesn\'t show its new location.');
  } },
  { page: 'Package Search', do: 'On any package, click the three dots, then Dispose. Read the reasons, then click Cancel.', see: 'The list of reasons shows.', person: 'MMB to say if the reasons match the ones they use.', run: async (t) => {
    await t.menu('Package Search'); await t.dots(t.row('TST04790'), /Dispose/, 'the package'); t.must(await t.dialog.locator('select option').count() > 3, 'The list of reasons is nearly empty.'); await t.click('Cancel', t.dialog);
  } },
  { page: 'Package Intake', do: 'Fill in a package for TST04790, then click Save package.', see: 'A "Package saved" message shows the new package number.', run: async (t) => {
    await fillPackage(t); await t.click('Save package'); t.must(/TST\d+/.test(await t.message('Package saved')), 'The message doesn\'t show the package number.');
  } },
  { page: 'Package Intake', do: 'Start a new package and choose tomorrow as the Receive date. Click Save package.', see: 'The page says the receive date cannot be in the future. Nothing is saved.', run: async (t) => {
    await fillPackage(t); const before = await t.page.locator('.mantine-Notification-root').filter({ hasText: 'Package saved' }).count(); await t.fill(t.field('ReceiveDate'), day(1), 'Receive date'); await t.click('Save package');
    await t.see(t.main.getByText('Receive date cannot be in the future'), 'It didn\'t say the receive date cannot be in the future.'); t.must(await t.page.locator('.mantine-Notification-root').filter({ hasText: 'Package saved' }).count() <= before, 'The package was saved.');
  } },
  { page: 'Package Intake', do: 'Start a new package and enter donor TST04821, who is not approved yet.', see: 'The page says the donor isn\'t management approved and to hold the package in quarantine. A "Use quarantine freezer" button shows.', run: async (t) => {
    await t.go('/receiving/packages/new'); await t.fill(t.field('DonorNumber'), 'TST04821', 'Donor number'); await t.see(t.main.getByText(/not management approved\. Hold the package in quarantine/), 'The quarantine warning didn\'t show.'); await t.see(t.main.getByRole('button', { name: 'Use quarantine freezer' }), 'There is no "Use quarantine freezer" button.');
  } },
  { page: 'Storage', do: 'Open Storage and click FRZ-A1.', see: 'You see how full it is, and the packages stored there.', run: async (t) => {
    await t.menu('Storage'); await t.main.getByText('FRZ-A1').first().click({ timeout: 8000 }); await t.see(t.main.getByText(/% full/), 'It doesn\'t say how full the freezer is.'); await t.see(t.row('FRZ-A1'), 'It doesn\'t list the packages stored there.');
  } },
  { page: 'Storage', do: 'Under "Coolers out with donors", click the three dots on a cooler, then Check in. Check the details and click Check in.', see: 'A message says the cooler was checked in, and it leaves the list.', run: async (t) => {
    await t.menu('Storage'); await t.see(t.rows, 'No coolers are out with donors.'); const n = await t.rows.count(); await t.dots(t.rows.first(), /Check in/, 'the cooler'); await t.click('Check in', t.dialog); await t.message('checked in'); await t.until(async () => await t.rows.count() < n || !await t.rows.getByRole('button', { name: 'Row actions' }).count(), 'The cooler is still in the list.');
  } },
  refused('donors', '/screening/donors'), refused('lab batches', '/lab/batches'),
];

const Lab: Step[] = [
  { page: 'Thaw', do: 'Click "No flags", tick any two packages, click "Add to today\'s thaw group", then Add.', see: 'A "2 packages added to today\'s thaw group" message shows, and both are in the thaw group.', run: async (t) => {
    await t.menu('Thaw'); await t.click(/^No flags/); await t.settle(); const box = t.page.locator('table.mm-table tbody').last().getByRole('checkbox'); await box.nth(0).check({ timeout: 8000 }).catch(() => { throw new Problem('No package can be ticked.'); }); await box.nth(1).check();
    await t.click("Add to today's thaw group"); await t.click('Add', t.dialog); await t.message("2 packages added to today's thaw group"); await t.see(t.main.getByText(/Today's thaw group · 2 packages/), 'The thaw group doesn\'t show 2 packages.');
  } },
  { page: 'Thaw', do: 'Click Create blue pool, check the packages and ounces, then click Create blue pool.', see: 'A "Blue pool created" message shows the new pool number, and the new pool opens.', run: async (t) => {
    await t.menu('Thaw'); await t.click('Create blue pool', t.main); await t.click('Create blue pool', t.dialog); await t.message('Blue pool created'); await t.until(async () => /\/lab\/blue-pools\/\w+$/.test(t.page.url()), 'The new pool didn\'t open.');
  } },
  { page: 'Blue pools', do: 'Open Blue pools and click BPTEST05.', see: 'The pool opens and shows its size, packages, analysis and samples.', run: async (t) => {
    await t.menu('Blue pools'); await t.main.getByText('BPTEST05').first().click({ timeout: 8000 }).catch(() => { throw new Problem('BPTEST05 isn\'t in the list.'); }); for (const x of [/^Size$/, /^Packages/, /^Analysis$/, /^Lab samples/]) await t.see(t.main.getByText(x), 'The pool doesn\'t show its size, packages, analysis and samples.');
  } },
  { page: 'Batches', do: 'Open Batches and click TESTB005.', see: 'The batch opens and shows its status, bottles, dates, equipment and culture results.', run: async (t) => {
    await t.menu('Batches'); await t.main.getByText('TESTB005').first().click({ timeout: 8000 }).catch(() => { throw new Problem('TESTB005 isn\'t in the list.'); }); for (const x of [/^Status$/, /^Bottles/, /^Pasteurized$/, /^Mixer$/, /^Lab samples/]) await t.see(t.main.getByText(x), 'The batch doesn\'t show its status, bottles, dates, equipment and culture results.');
  } },
  { page: 'Create Batch', do: 'Click Create batch without filling anything in.', see: 'Each required box says it is required. Nothing is saved.', look: true, run: async (t) => {
    await t.go('/lab/batches/new'); await t.main.getByRole('button', { name: 'Create batch', exact: true }).last().click({ timeout: 8000 }); for (const x of ['Blue pool ID', 'Milk grade', 'Batch size', 'Bottle size', 'Mixer']) await t.see(t.main.getByText(`${x} is required`), `It didn't say "${x} is required".`); await t.noMessage('Batch created');
  } },
  { page: 'Create Batch', do: 'Leave Batch ID blank, fill in the other required boxes, then click Create batch.', see: 'A "Batch created" message shows the number the site gave the batch.', run: async (t) => {
    await t.go('/lab/batches/new'); for (const [k, v, n] of [['BluePoolId', 'BPTEST51', 'Blue pool ID'], ['BatchSize', '40', 'Batch size'], ['Mixer', 'M-1', 'Mixer']]) await t.fill(t.field(k), v, n); await t.pick('MilkGrade', /Mature$/, 'Milk grade'); await t.pick('BottleSize', /^4 oz/, 'Bottle size');
    await t.main.getByRole('button', { name: 'Create batch', exact: true }).last().click(); t.memory.batch = (await t.message('Batch created')).match(/Batch ([A-Z]+\d{6,})/)?.[1] ?? ''; t.must(t.memory.batch, 'The message doesn\'t show the batch number.');
  } },
  { page: 'Batches', do: 'Without refreshing the page, open Batches.', see: 'The new batch number is in the list.', run: async (t) => { t.must(t.memory.batch, 'There is no new batch to look for, because creating one didn\'t work.'); await t.menu('Batches'); await t.see(t.row(t.memory.batch), 'The new batch isn\'t in the list.'); } },
  { page: 'Samples', do: 'Open Samples and look at the ones waiting for results.', see: 'You see each sample\'s type, test number, batch or pool, and dates.', run: async (t) => {
    await t.menu('Samples'); const head = await t.page.locator('table.mm-table thead').first().innerText(); t.must(['Type', 'Test #', 'Batch / blue pool', 'Sampled'].every((x) => head.toLowerCase().includes(x.toLowerCase())), 'The list is missing the type, test number, batch or dates.'); await t.see(t.rows, 'No samples are listed.');
  } },
  { page: 'Batch review', do: 'On TESTB004, click Recommend. Leave Clear chosen, then click Recommend Clear.', see: 'A "Recommendation sent" message shows, and the batch now says "Waiting on supervisor".', run: async (t) => {
    await t.menu('Batch review'); await t.main.getByRole('button', { name: 'Recommend', exact: true }).and(t.page.locator(':enabled')).first().click({ timeout: 8000 }).catch(() => { throw new Problem('No batch can be recommended.'); }); await t.click('Recommend Clear', t.dialog);
    t.must((await t.message('Recommendation sent')).includes('TESTB004'), 'The recommendation wasn\'t for TESTB004.'); await t.see(t.main.getByRole('button', { name: 'Waiting on supervisor 2' }), 'The batch isn\'t waiting on the supervisor.');
  } },
  { page: 'Batch review', do: 'Look at TESTB005, which is waiting on the supervisor.', see: 'Only a supervisor can approve it: a Lab user has no Approve / Send back button.', person: 'MMB to say who should be able to approve a batch.', run: async (t) => {
    await t.menu('Batch review'); await t.see(t.main.getByText('TESTB005').first(), 'TESTB005 isn\'t in the list.'); if (!approver(t)) await t.not(t.main.getByRole('button', { name: 'Approve / Send back' }), 'Any Lab user can see and use the Approve / Send back button.');
  } },
  { page: 'Discards', do: 'Open Discards and click each button above the list (Packages, Blue pools, Bottles, Samples).', see: 'Each list shows what was discarded.', run: async (t) => { await t.menu('Discards'); for (const x of ['Packages', 'Blue pools', 'Bottles', 'Samples']) await countButton(t, x); } },
  refused('donors', '/screening/donors'), refused('packages', '/receiving/packages'),
];

async function openRequest(t: Tester) {
  await t.go('/distribution/requests/new'); await t.fill(t.page.getByLabel('Recipient ID'), '11032601', 'Recipient ID'); await t.click('Find recipient'); await t.until(async () => !!await t.field('FirstName').first().inputValue({ timeout: 1000 }).catch(() => ''), 'The form didn\'t open with the recipient\'s name.');
  await t.settle(); await t.page.waitForTimeout(500);
}
const scan = async (t: Tester, bottle: string) => { const s = t.page.getByLabel('Scan bottle'); await t.fill(s, bottle, 'Scan bottle'); await s.press('Enter'); };
const Distribution: Step[] = [
  { page: 'New Request', do: 'Type recipient ID 99999999 and click Find recipient.', see: 'The page says there is no recipient with that ID.', run: async (t) => { await t.go('/distribution/requests/new'); await t.fill(t.page.getByLabel('Recipient ID'), '99999999', 'Recipient ID'); await t.click('Find recipient'); await t.see(t.main.getByText('No recipient with ID 99999999.'), 'It didn\'t say there is no recipient with that ID.'); } },
  { page: 'New Request', do: 'Type recipient ID 11032601 and click Find recipient.', see: 'The form opens with the recipient\'s name filled in.', run: openRequest },
  { page: 'New Request', do: 'Click Create request without filling in the item.', see: 'The page says the part #, description and price are required. Nothing is saved.', run: async (t) => { await openRequest(t); await t.click('Create request'); for (const x of ['Part # is required', 'Description is required', 'Price required']) await t.see(t.main.getByText(x), `It didn't say "${x}".`); await t.noMessage('Request created'); } },
  { page: 'New Request', do: 'Fill in one item, then click Create request.', see: 'A "Request created" message shows the request number.', run: async (t) => {
    await openRequest(t); for (const [k, v, n] of [['items.0.partnumber', '1001', 'Part #'], ['items.0.description', 'Test milk 4 oz', 'Description'], ['items.0.priceperunit', '5', 'Price']]) await t.fill(t.field(k), v, n); await t.click('Create request'); t.must(/Request \d+/.test(await t.message('Request created')), 'The message doesn\'t show the request number.');
  } },
  { page: 'Ship Bottles', do: 'Choose the pending request, enter cooler number 3, and scan TESTB001-002.', see: 'The bottle is added to the table with its size, grade and expiry date.', run: async (t) => {
    await t.menu('Ship Bottles'); await t.page.getByRole('combobox', { name: /^Pending request/ }).click({ timeout: 8000 }); await t.page.getByRole('option').filter({ visible: true }).first().click({ timeout: 8000 }).catch(() => { throw new Problem('There is no pending request.'); });
    await t.fill(t.page.getByLabel('Cooler number'), '3', 'Cooler number'); await scan(t, 'TESTB001-002'); await t.see(t.main.locator('table tbody tr').filter({ hasText: /TESTB001-002[\s\S]*4 oz[\s\S]*Mature[\s\S]*\d{2}\/\d{2}\/\d{4}/ }), 'The bottle isn\'t in the table with its size, grade and expiry date.');
  } },
  { page: 'Ship Bottles', do: 'Scan TESTB001-002 again.', see: 'The page says the bottle is already scanned.', run: async (t) => { await scan(t, 'TESTB001-002'); await t.see(t.main.getByText(/TESTB001-002 is already scanned/), 'It didn\'t say the bottle is already scanned.'); } },
  { page: 'Ship Bottles', do: 'Scan TESTB009-001.', see: 'The page says the bottle is not in inventory.', run: async (t) => { await scan(t, 'TESTB009-001'); await t.see(t.main.getByText(/TESTB009-001 is not in inventory/), 'It didn\'t say the bottle is not in inventory.'); } },
  { page: 'Ship Bottles', do: 'Click Create shipment.', see: 'A "Shipment created" message shows.', run: async (t) => { await t.fill(t.page.getByLabel('Scan bottle'), '', 'Scan bottle'); await t.click('Create shipment'); await t.message('Shipment created'); } },
  refused('donors', '/screening/donors'), refused('lab batches', '/lab/batches'),
];

const Accounting: Step[] = [
  { page: 'Reports', do: 'Open Reports.', see: 'The page opens. It says it is not built yet, which is expected for now.', look: true, run: async (t) => { await t.go('/reports'); t.must(await t.outcome() === 'opens', 'Reports didn\'t open.'); } },
  refused('donors', '/screening/donors'), refused('requests', '/distribution/requests/new'),
];

const ViewOnly: Step[] = [
  { page: 'Donor Search', do: 'Open Donor Search.', see: 'The page opens, but there is no + Add Donor button.', look: true, run: async (t) => { await t.menu('Donor Search'); await t.not(t.main.getByText('+ Add Donor'), 'A view-only person can see + Add Donor.'); } },
  { page: 'Donor record', do: 'Open the record for TST04821 and look through the tabs.', see: 'You can read every tab. There is no Edit, Assign or Send to nurse button, and you can\'t add a note.', run: async (t) => {
    await t.openDonor('TST04821'); for (const x of await t.page.getByRole('tab').allInnerTexts()) { await t.tab(x.trim()); await t.not(t.main.getByRole('button', { name: /^(Edit|Assign…|Send to nurse|Save note|Add deferral|Upload documents|Save Donor Log|Record)$/ }), `A view-only person can see a button that changes something on the ${x.trim()} tab.`); }
  } },
  { page: 'Add Donor', do: 'Open the address /screening/add-donor', see: 'The page says you have view-only access and can\'t add or change records.', look: true, run: async (t) => { await t.go('/screening/add-donor'); t.must(await t.outcome() === 'refused (view-only)', 'It didn\'t say you have view-only access.'); } },
];

export interface Tab { name: string; steps: Step[] }
/** The menu step is the same for everyone: exactly the pages this person's roles should have. */
const menuStep = (me: Me): Step => {
  const want = expectedMenu(me);
  return { page: 'Menu', do: 'Look at the menu on the left after signing in.', see: `You see only: ${want.join(', ') || 'no pages'}.`, look: true, run: async (t) => {
    const got = await t.menuLinks(); const missing = want.filter((x) => !got.includes(x)); const extra = got.filter((x) => !want.includes(x));
    t.must(!missing.length && !extra.length, [missing.length ? `The menu is missing ${missing.join(', ')}.` : '', extra.length ? `The menu also shows ${extra.join(', ')}.` : ''].filter(Boolean).join(' '));
  } };
};
/** "Who can open what": every page's address, tried as this person. */
const whoCanOpenWhat = (me: Me, realRecords: boolean): Step[] => pages().filter((p) => !(p.record && realRecords)).map((p) => {
  const want = expected(p, me);
  return { page: `${p.area}: ${p.name}`, do: `Open the address ${p.path}`, see: want === 'opens' ? 'The page opens.' : want === 'refused' ? 'The page is refused.' : 'The page is refused as view-only.', look: true, run: async (t) => {
    await t.go(p.path); let got = await t.outcome(); for (const end = Date.now() + 1500; got !== want && Date.now() < end;) { await t.page.waitForTimeout(150); got = await t.outcome(); }
    t.must(got === want, got === 'opens' ? 'It opened, but this role shouldn\'t see it.' : `It was ${got}, but it should ${want === 'opens' ? 'open' : `be ${want}`}.`);
  } };
});

/** The checklist tabs for the person who signed in. */
export function tabsFor(me: Me, realRecords: boolean): Tab[] {
  const tabs: Tab[] = [];
  const own = (role: string, name: string, steps: Step[]) => { if (me.full.includes(role)) tabs.push({ name, steps: steps.filter((s) => !s.page.startsWith('Pages that are not yours') || !opensFor(me, s)) }); };
  own('Screener', 'Screener', Screener); own('Management', 'Nurse', Nurse); own('Receiver', 'Receiver', Receiver); own('Lab', 'Lab', Lab); own('Delivery', 'Distribution', Distribution); own('Accounting', 'Accounting', Accounting);
  if (me.view.includes('Screener')) tabs.push({ name: 'View only', steps: ViewOnly });
  if (tabs.length) tabs[0] = { ...tabs[0], steps: [menuStep(me), ...tabs[0].steps] }; else tabs.push({ name: 'Menu', steps: [menuStep(me)] });
  tabs.push({ name: 'Who can open what', steps: whoCanOpenWhat(me, realRecords) });
  return tabs;
}
/** Someone with several roles may rightly see a page that isn't for one of them. */
const opensFor = (me: Me, s: Step) => pages().some((p) => s.do.endsWith(p.path) && expected(p, me) === 'opens');
