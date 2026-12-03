// What paude streams back for a start or a send, line by line as JSON, however the chunks fall
export const readAnswers = async function* (body) {
	const decoder = new TextDecoder();
	let buffered = '';

	for await (const chunk of body) {
		buffered += decoder.decode(chunk, { stream: true });

		const lines = buffered.split('\n');

		buffered = lines.pop();
		for (const line of lines) if (line.trim()) yield JSON.parse(line);
	}
	if (buffered.trim()) yield JSON.parse(buffered);
};
