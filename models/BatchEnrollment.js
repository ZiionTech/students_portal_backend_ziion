import mongoose from 'mongoose';
const schema = new mongoose.Schema(
	{
		student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
		batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true },
		enrolledAt: { type: Date, default: Date.now },
		endedAt: Date,
		status: { type: String, enum: ['Active', 'Completed', 'Transferred', 'Removed'], default: 'Active' },
		history: [
			{
				action: String,
				fromBatch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch' },
				toBatch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch' },
				by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
				at: { type: Date, default: Date.now },
				note: String,
			},
		],
	},
	{ timestamps: true }
);
schema.index({ student: 1, batch: 1, status: 1 });
schema.index({ student: 1, batch: 1 }, { unique: true, partialFilterExpression: { status: 'Active' } });
export default mongoose.model('BatchEnrollment', schema);
