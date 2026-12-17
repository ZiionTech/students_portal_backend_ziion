import mongoose from 'mongoose';

const schema = new mongoose.Schema(
	{
		batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true },
		date: { type: Date, required: true },
		topic: { type: String, required: true, trim: true, maxlength: 250 },
		trainer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
		createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
		updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
		history: [
			{
				topic: { type: String, required: true, trim: true, maxlength: 250 },
				changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
				changedAt: { type: Date, default: Date.now },
			},
		],
	},
	{ timestamps: true }
);
schema.index({ batch: 1, date: 1 }, { unique: true });

export default mongoose.model('ClassSession', schema);
