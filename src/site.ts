/** The sites that can be tested. */
export interface Site {
  key: 'DEV' | 'TEST';
  url: string;
  /** "microsoft": a person signs in on Microsoft's own page. "switches": the site's sign-in page has a switch for each role. */
  signIn: 'microsoft' | 'switches';
  /**
   * The site holds copies of real records. Then only the steps that look are run, anything that would save is blocked,
   * and nothing the site shows is written down: no pictures, and only our own words in the report.
   */
  realRecords: boolean;
  about: string;
}
export const SITES: Site[] = [
  { key: 'TEST', url: 'https://happy-dune-07457a51e.4.azurestaticapps.net', signIn: 'microsoft', realRecords: true, about: 'Sign in with Microsoft. Copies of real records, so it only looks and never saves.' },
  { key: 'DEV', url: 'https://moms2-test.ti-data-lab.workers.dev', signIn: 'switches', realRecords: false, about: 'Made-up data, so every step runs. No Microsoft sign-in: you choose the role.' },
];
