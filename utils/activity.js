import ActivityLog from '../models/ActivityLog.js';
export default async function logActivity(req, type, description, related = {}) {
	try {
		await ActivityLog.create({
			user: req.user?._id,
			userName: req.user?.name,
			role: req.user?.role,
			type,
			description,
			...related,
		});
	} catch (error) {
		console.error('Activity log failed:', error.message);
	}
}
