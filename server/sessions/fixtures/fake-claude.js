#!/usr/bin/env bun
// Stands in for the claude CLI in tests: titles itself the way Claude Code does, goes busy on "work", redraws on a
// resize, says so when continued, names its editor on "editor", echoes other lines, and exits on "exit"
const write = text => process.stdout.write(text);
const title = text => write(`\x1b]0;${text}\x07`);

const MOUSE = '\x1b[?1000h\x1b[?1002h\x1b[?1003h\x1b[?1006h';

title('✳ Fake session');
// Claude's modes at startup: bracketed paste, focus reports, the alternate screen, then the mouse
write(`\x1b[?2004h\x1b[?1004h\x1b[?1049h${MOUSE}`);
write('ready\r\n');
// What Claude does on a size change: draws the screen again, its title and mouse modes too, so one attached after it
// began still has them; never the alternate screen, bracketed paste or focus reports
process.stdout.on('resize', () => {
	write(MOUSE);
	title('✳ Fake session');
	write(`redrawn at ${process.stdout.columns}x${process.stdout.rows}\r\n`);
});

process.on('SIGCONT', () => write('continued\r\n'));

for await (const line of console) {
	if (line === 'exit') process.exit(0);
	if (line === 'editor') write(`editor: ${process.env.VISUAL} | ${process.env.EDITOR}\r\n`);
	if (line === 'work') {
		title('◐ Fake session');
		await Bun.sleep(150);
		title('◑ Fake session');
		await Bun.sleep(150);
		title('✳ Fake session');
		write('✻ Worked for 1s · done 2:48 PM\r\n');
	} else if (line !== 'editor') write(`echo: ${line}\r\n`);
}
