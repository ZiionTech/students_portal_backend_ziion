import mongoose from 'mongoose';

const schema = new mongoose.Schema(
	{
		type: { type: String, enum: ['attendance-reminder', 'monthly-report'], required: true },
		student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
		periodKey: { type: String, required: true },
		recipient: { type: String, required: true },
		sentAt: { type: Date, default: Date.now },
	},
	{ timestamps: true }
);
schema.index({ type: 1, student: 1, periodKey: 1 }, { unique: true });

export default mongoose.model('NotificationLog', schema);
