import Counter from '../models/Counter.js';

export default async function generateId(key, prefix) {
	const counter = await Counter.findOneAndUpdate(
		{ key },
		{ $inc: { sequence: 1 } },
		{ new: true, upsert: true, setDefaultsOnInsert: true }
	);
	return `${prefix}-${String(counter.sequence).padStart(6, '0')}`;
}
