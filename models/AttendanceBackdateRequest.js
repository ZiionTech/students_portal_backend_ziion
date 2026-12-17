import mongoose from 'mongoose';

const schema = new mongoose.Schema(
	{
		trainer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
		batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true },
		date: { type: Date, required: true },
		reason: { type: String, required: true, trim: true, maxlength: 1000 },
		status: { type: String, enum: ['Pending', 'Approved', 'Rejected', 'Used'], default: 'Pending' },
		reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
		reviewedAt: Date,
		usedAt: Date,
	},
	{ timestamps: true }
);

schema.index({ trainer: 1, batch: 1, date: 1, status: 1 });

export default mongoose.model('AttendanceBackdateRequest', schema);
