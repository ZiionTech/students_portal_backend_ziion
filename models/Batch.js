import mongoose from 'mongoose';
import generateId from '../utils/generateId.js';
const schema = new mongoose.Schema(
	{
		name: { type: String, required: true, trim: true },
		batchId: { type: String, unique: true, trim: true },
		course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
		trainers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
		history: [
			{
				action: { type: String, required: true },
				details: { type: String, default: '' },
				previousTrainers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
				newTrainers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
				changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
				changedAt: { type: Date, default: Date.now },
			},
		],
		startDate: { type: Date, required: true },
		expectedCompletionDate: Date,
		classTimings: String,
		weeklySchedule: [String],
		status: { type: String, enum: ['Upcoming', 'Active', 'Completed'], default: 'Upcoming' },
		archived: { type: Boolean, default: false },
	},
	{ timestamps: true }
);
schema.pre('validate', async function () {
	if (!this.batchId) this.batchId = await generateId('batch', 'ZT-BAT');
});
export default mongoose.model('Batch', schema);
