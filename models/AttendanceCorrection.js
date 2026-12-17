import mongoose from 'mongoose';
const schema = new mongoose.Schema(
	{
		attendance: { type: mongoose.Schema.Types.ObjectId, ref: 'Attendance', required: true },
		requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
		previousStatus: String,
		newStatus: { type: String, enum: ['Present', 'Online', 'Absent', 'Late', 'Leave'] },
		reason: { type: String, required: true },
		status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
		reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
		reviewedAt: Date,
	},
	{ timestamps: true }
);
export default mongoose.model('AttendanceCorrection', schema);
