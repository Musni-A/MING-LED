import { Router } from 'express';
import { isObjectIdOrHexString } from 'mongoose';
import { PartsHistory } from '../mongoose/schema/partsHistory.mjs';
import { isAuthenticated, requireRoles } from '../middleware/auth.mjs';
import { isValidCalendarDate, parseMovementDate } from '../util/movementDate.mjs';
import { PartsMovementError, reversePartsMovement } from '../util/partsMovements.mjs';

const router = Router();
const partsAccess = [isAuthenticated, requireRoles('Admin', 'Component-parts-SK')];
const adminAccess = [isAuthenticated, requireRoles('Admin')];

// Older clients post the PATCH response back here. Confirm the existing movement
// without creating duplicate history or trusting quantities supplied by the browser.
router.post('/createPartsHistory', ...partsAccess, async (req, res) => {
    const { date, error } = parseMovementDate(req.body?.date);
    if (error) return res.status(400).json({ success: false, message: error });
    const id = req.body?.movementId;
    if (!isObjectIdOrHexString(id)) {
        return res.status(400).json({ success: false, message: 'Use a saved parts movement.' });
    }
    const data = await PartsHistory.findOne({ date, 'partsOfWatts._id': id }).lean();
    if (!data) return res.status(404).json({ success: false, message: 'Parts movement not found.' });
    res.json({ success: true, message: 'Parts inventory updated.', data });
});

function changeMovement(restore) {
    return async (req, res) => {
        const { id } = req.params;
        if (!isObjectIdOrHexString(id)) {
            return res.status(400).json({ success: false, message: 'Choose a valid parts movement.' });
        }
        try {
            const result = await reversePartsMovement({
                id, revision: req.body?.revision, restore, userId: req.user._id,
            });
            res.json({ success: true, ...result });
        } catch (error) {
            if (error instanceof PartsMovementError) {
                return res.status(error.status).json({ success: false, message: error.message });
            }
            console.error('Parts history change failed.', error.name);
            res.status(500).json({ success: false, message: 'Check parts inventory and history before retrying.' });
        }
    };
}

router.delete('/parts-history/:id', ...adminAccess, changeMovement(false));
router.post('/parts-history/:id/restore', ...adminAccess, changeMovement(true));

// Static paths must come before /:date.
router.get('/parts-history/deleted', ...adminAccess, async (_req, res) => {
    const days = await PartsHistory.find({ 'deletedMovements.0': { $exists: true } })
        .select('date +deletedMovements').lean();
    const movements = days.flatMap((day) => day.deletedMovements.map(({ _id, movement, deletedAt }) => ({
        ...movement, _id, date: day.date, deletedAt,
    })));
    movements.sort((a, b) => b.deletedAt - a.deletedAt);
    res.json({ success: true, data: { partsOfWatts: movements } });
});

router.get('/parts-history/dates', ...partsAccess, async (_req, res) => {
    try {
        const dates = await PartsHistory.find({ 'partsOfWatts.0': { $exists: true } }, 'date').sort({ date: -1 }).lean();
        res.json({
            success: true,
            dates: dates.map((d) => d.date),
        });
    } catch {
        res.status(500).json({
            success: false,
            message: 'Could not load recorded dates.',
        });
    }
});

router.get('/parts-history/:date', ...partsAccess, async (req, res) => {
    try {
        const { date } = req.params;
        if (!isValidCalendarDate(date)) {
            return res.status(400).json({
                success: false,
                message: 'Choose a valid date in YYYY-MM-DD format.',
            });
        }

        const days = await PartsHistory.find({ date }).lean();
        const partsOfWatts = days.flatMap((day) =>
            day.partsOfWatts.map((row) => ({ ...row, revision: day.__v ?? 0 }))
        );
        res.json({
            success: true,
            data: { ...days[0], date: days[0]?.date ?? date, partsOfWatts },
        });
    } catch {
        res.status(500).json({
            success: false,
            message: 'Could not load parts history.',
        });
    }
});

export default router;
