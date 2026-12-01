import {
  latestPostgresRelease,
  newerPostgresMajor,
  pickPostgresRelease,
  postgresMajor,
  postgresNotesText,
  postgresReleaseHistory,
  postgresVersionsBetween,
} from './postgres.releases';
import { parsePostgresVersion } from './postgres.client';

const MAJORS = [
  { major: '9.6', latestMinor: '24', supported: false },
  { major: '16', latestMinor: '16', supported: true },
  { major: '17', latestMinor: '12', supported: true },
  { major: '18', latestMinor: '7', supported: true },
  { major: '19', latestMinor: '0', supported: true, current: true },
];

const PAGE = `<html><body><div id="docContent"><div class="navheader">nav</div>
<div class="sect1" id="RELEASE-17-6"><div class="titlepage"><h2 class="title">E.7.&nbsp;Release 17.6 <a href="#x" class="id_link">#</a></h2></div>
<div class="toc"><dl><dt>E.7.1. Migration</dt></dl></div>
<p><strong>Release date:&nbsp;</strong>2025-08-14</p>
<div class="sect2"><h3 class="title">Migration to Version 17.6</h3><p>A dump/restore is not required &amp; nothing else.</p></div>
<ul><li class="listitem"><p>Fix a crash in <span>libpq</span></p></li></ul>
</div><div class="navfooter">footer</div></div></body></html>`;

describe('postgres.releases', () => {
  afterEach(() => jest.restoreAllMocks());

  it('reads the installed version from server_version', () => {
    expect(parsePostgresVersion('17.5 (Debian 17.5-1.pgdg120+1)')).toBe('17.5');
    expect(parsePostgresVersion('16.4')).toBe('16.4');
  });

  it('knows the major of old and new version schemes', () => {
    expect(postgresMajor('17.5')).toBe('17');
    expect(postgresMajor('v9.6.21')).toBe('9.6');
  });

  it('offers only the latest minor of the installed major', () => {
    expect(pickPostgresRelease(MAJORS, '17.5')).toEqual({
      version: '17.12',
      url: 'https://www.postgresql.org/docs/release/17.12/',
    });
    expect(pickPostgresRelease(MAJORS, '9.6.20')?.version).toBe('9.6.24');
    expect(pickPostgresRelease(MAJORS, '12.3')).toBeNull();
  });

  it('finds a newer supported major', () => {
    expect(newerPostgresMajor(MAJORS, '17.5')?.major).toBe('19');
    expect(newerPostgresMajor(MAJORS, '19.0')).toBeNull();
  });

  it('lists the versions in between within the major', () => {
    expect(postgresVersionsBetween('17.5', '17.8')).toEqual([
      '17.6',
      '17.7',
      '17.8',
    ]);
    expect(postgresVersionsBetween('9.6.22', '9.6.24')).toEqual([
      '9.6.23',
      '9.6.24',
    ]);
  });

  it('turns the release notes page into text', () => {
    const text = postgresNotesText(PAGE);
    expect(text).toContain('## E.7. Release 17.6');
    expect(text).toContain('Release date: 2025-08-14');
    expect(text).toContain('A dump/restore is not required & nothing else.');
    expect(text).toContain('- Fix a crash in libpq');
    expect(text).not.toContain('footer');
    expect(text).not.toContain('Migration\n');
    expect(postgresNotesText('<html>nada</html>')).toBe('');
  });

  it('fetches the latest minor from versions.json', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(MAJORS)));
    await expect(latestPostgresRelease('18.2')).resolves.toEqual({
      version: '18.7',
      url: 'https://www.postgresql.org/docs/release/18.7/',
    });
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://www.postgresql.org/versions.json',
    );
  });

  it('builds the notes of each minor and mentions the newer major', async () => {
    jest.spyOn(global, 'fetch').mockImplementation((input) => {
      const url = input as string;
      if (url.endsWith('versions.json')) {
        return Promise.resolve(new Response(JSON.stringify(MAJORS)));
      }
      if (url.includes('/17.6/')) return Promise.resolve(new Response(PAGE));
      return Promise.resolve(new Response('', { status: 404 }));
    });
    const notes = await postgresReleaseHistory('17.5', '17.7');
    expect(notes.map((note) => note.version)).toEqual(['17.6', '17.7']);
    expect(notes[0].publishedAt).toBe('2025-08-14');
    expect(notes[0].body).toContain('Fix a crash');
    expect(notes[1].body).toContain('não consegui ler as notas');
    expect(notes[1].body).toContain('a 19.0');
  });
});
