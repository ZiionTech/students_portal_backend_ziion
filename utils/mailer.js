import net from 'node:net';
import tls from 'node:tls';

export function mailIsConfigured() {
	const host = String(process.env.SMTP_HOST || '').trim().toLowerCase();
	const from = String(process.env.MAIL_FROM || '').trim().toLowerCase();
	const user = String(process.env.SMTP_USER || '').trim().toLowerCase();
	return Boolean(
		host && from &&
		!host.includes('example.com') && !host.includes('your-smtp') &&
		!from.includes('example.com') && !from.includes('your-email') &&
		!user.includes('your-smtp')
	);
}

function connect(options, secure) {
	return new Promise((resolve, reject) => {
		const socket = secure ? tls.connect(options, () => resolve(socket)) : net.createConnection(options, () => resolve(socket));
		socket.setTimeout(30000, () => socket.destroy(new Error('SMTP connection timed out.')));
		socket.once('error', reject);
	});
}

function createReader(socket) {
	let buffer = '';
	let lines = [];
	let pending = null;
	const queue = [];
	const onData = (chunk) => {
		buffer += chunk.toString('utf8');
		let newline;
		while ((newline = buffer.indexOf('\n')) >= 0) {
			const line = buffer.slice(0, newline).replace(/\r$/, '');
			buffer = buffer.slice(newline + 1);
			lines.push(line);
			if (/^\d{3} /.test(line)) {
				const response = lines;
				lines = [];
				if (pending) { const resolve = pending; pending = null; resolve(response); }
				else queue.push(response);
			}
		}
	};
	socket.on('data', onData);
	return {
		read() {
			if (queue.length) return Promise.resolve(queue.shift());
			return new Promise((resolve, reject) => {
				pending = resolve;
				const onError = (error) => { pending = null; reject(error); };
				socket.once('error', onError);
				const original = pending;
				pending = (value) => { socket.removeListener('error', onError); original(value); };
			});
		},
		close() { socket.removeListener('data', onData); },
	};
}

function codeOf(response) { return Number(response.at(-1)?.slice(0, 3)); }
async function expect(reader, allowed) {
	const response = await reader.read();
	if (!allowed.includes(codeOf(response))) throw new Error(`SMTP error ${codeOf(response)}: ${response.join(' ')}`);
	return response.join('\n');
}
function command(socket, reader, value, allowed) {
	socket.write(`${value}\r\n`);
	return expect(reader, allowed);
}
const base64Lines = (value) => Buffer.from(value, 'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n') || '';
const safeHeader = (value) => String(value || '').replace(/[\r\n]/g, ' ');

export async function sendEmail({ to, subject, text = '', html = '' }) {
	if (!mailIsConfigured()) throw new Error('SMTP_HOST and MAIL_FROM must be configured to send email.');
	const host = process.env.SMTP_HOST;
	const port = Number(process.env.SMTP_PORT || 587);
	const implicitTls = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true';
	let socket = await connect({ host, port, servername: host }, implicitTls);
	let reader = createReader(socket);
	let tlsActive = implicitTls;
	try {
		await expect(reader, [220]);
		const hello = await command(socket, reader, `EHLO ${process.env.SMTP_HELO || 'localhost'}`, [250]);
		if (!implicitTls && port !== 25 && /STARTTLS/i.test(hello)) {
			await command(socket, reader, 'STARTTLS', [220]);
			reader.close();
			socket = await new Promise((resolve, reject) => {
				const secureSocket = tls.connect({ socket, servername: host }, () => resolve(secureSocket));
				secureSocket.setTimeout(30000, () => secureSocket.destroy(new Error('SMTP connection timed out.')));
				secureSocket.once('error', reject);
			});
			tlsActive = true;
			reader = createReader(socket);
			await command(socket, reader, `EHLO ${process.env.SMTP_HELO || 'localhost'}`, [250]);
		}
		if (process.env.SMTP_USER) {
			if (!tlsActive) throw new Error('Refusing to send SMTP credentials without TLS. Enable SMTP_SECURE or STARTTLS.');
			await command(socket, reader, 'AUTH LOGIN', [334]);
			await command(socket, reader, Buffer.from(process.env.SMTP_USER).toString('base64'), [334]);
			await command(socket, reader, Buffer.from(process.env.SMTP_PASS || '').toString('base64'), [235]);
		}
		const from = process.env.MAIL_FROM.match(/<([^>]+)>/)?.[1] || process.env.MAIL_FROM;
		const recipient = String(to).trim();
		await command(socket, reader, `MAIL FROM:<${safeHeader(from)}>`, [250]);
		await command(socket, reader, `RCPT TO:<${safeHeader(recipient)}>`, [250, 251]);
		await command(socket, reader, 'DATA', [354]);
		const boundary = `ziion-${Date.now()}-${Math.random().toString(16).slice(2)}`;
		const encodedSubject = `=?UTF-8?B?${Buffer.from(safeHeader(subject)).toString('base64')}?=`;
		const message = [
			`From: ${safeHeader(process.env.MAIL_FROM)}`,
			`To: ${safeHeader(recipient)}`,
			`Subject: ${encodedSubject}`,
			'MIME-Version: 1.0',
			`Content-Type: multipart/alternative; boundary="${boundary}"`,
			'',
			`--${boundary}`,
			'Content-Type: text/plain; charset=UTF-8',
			'Content-Transfer-Encoding: base64',
			'',
			base64Lines(text),
			`--${boundary}`,
			'Content-Type: text/html; charset=UTF-8',
			'Content-Transfer-Encoding: base64',
			'',
			base64Lines(html),
			`--${boundary}--`,
			'.',
		].join('\r\n');
		socket.write(`${message}\r\n`);
		await expect(reader, [250]);
		socket.write('QUIT\r\n');
	} finally {
		reader.close();
		socket.end();
	}
}
