import { Router } from "express";
import { isObjectIdOrHexString } from "mongoose";
import { LightWatts } from "../mongoose/schema/lightWatts.mjs";
import { isAuthenticated, requireRoles } from "../middleware/auth.mjs";
import { parseMovementDate } from "../util/movementDate.mjs";
import { PartsMovementError, recordPartsMovement } from "../util/partsMovements.mjs";

const router = Router();
const catalogReadRoles = [isAuthenticated, requireRoles("Admin", "Component-parts-SK", "Finishing-goods-SK")];

router.post("/lightWatts", isAuthenticated, requireRoles("Admin"), async (req, res) => {
    const startTime = Date.now();

    try {
        const { body } = req;

        if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length === 0) {
            return res.status(400).json({
                success: false,
                message: "Request body is required",
                code: "INVALID_REQUEST",
            });
        }

        if (typeof body.watts !== "string" && typeof body.watts !== "number") {
            return res.status(400).json({
                success: false,
                message: "Watts value is required",
                code: "MISSING_FIELD",
                field: "watts",
            });
        }
        const sanitizedWatts = String(body.watts).trim();
        if (!sanitizedWatts) {
            return res.status(400).json({
                success: false,
                message: "Watts value is required",
                code: "MISSING_FIELD",
                field: "watts",
            });
        }

        if (!body.typeName || typeof body.typeName !== "string" || body.typeName.trim().length === 0) {
            return res.status(400).json({
                success: false,
                message: "Type name must be a non-empty string",
                code: "INVALID_DATA_TYPE",
                field: "typeName",
            });
        }
        const sanitizedTypeName = body.typeName.trim();

        const price = body.price === undefined ? 0 : Number(body.price);
        const quantity = body.quantity === undefined ? 0 : Number(body.quantity);
        if (!Number.isFinite(price) || price < 0) {
            return res.status(400).json({
                success: false,
                message: "Price must be zero or a positive number",
                code: "VALIDATION_ERROR",
            });
        }
        if (!Number.isSafeInteger(quantity) || quantity < 0) {
            return res.status(400).json({
                success: false,
                message: "Quantity must be a non-negative whole number",
                code: "VALIDATION_ERROR",
            });
        }

        if (body.parts !== undefined && !Array.isArray(body.parts)) {
            return res.status(400).json({
                success: false,
                message: "Parts must be an array",
                code: "INVALID_DATA_TYPE",
            });
        }

        const sanitizedParts = [];
        for (const part of body.parts ?? []) {
            const partsName = typeof part?.partsName === "string" ? part.partsName.trim() : "";
            const partQty = part?.quantity === undefined || part?.quantity === "" ? 0 : Number(part.quantity);
            if (!partsName || !Number.isFinite(partQty) || partQty < 0) {
                return res.status(400).json({
                    success: false,
                    message: "Each part needs a valid name and non-negative quantity",
                    code: "VALIDATION_ERROR",
                });
            }
            sanitizedParts.push({ partsName, quantity: partQty });
        }

        const lightWatts = new LightWatts({
            typeName: sanitizedTypeName,
            watts: sanitizedWatts,
            price,
            quantity,
            parts: sanitizedParts,
        });

        const savedLightWatts = await lightWatts.save();
        const responseTime = Date.now() - startTime;

        res.status(201).json({
            success: true,
            message: "LightWatts created successfully",
            data: {
                lightWatts: {
                    id: savedLightWatts._id,
                    watts: savedLightWatts.watts,
                    typeName: savedLightWatts.typeName,
                    price: savedLightWatts.price,
                    quantity: savedLightWatts.quantity,
                    parts: savedLightWatts.parts,
                    createdAt: savedLightWatts.createdAt,
                },
            },
            metadata: {
                responseTime: `${responseTime}ms`,
                timestamp: new Date().toISOString(),
            },
        });
    } catch (err) {
        if (err.code === 11000) {
            const field = Object.keys(err.keyPattern || {})[0] || "field";
            return res.status(409).json({
                success: false,
                message: `Duplicate key error: ${field} already exists`,
                code: "DUPLICATE_KEY",
                field,
                timestamp: new Date().toISOString(),
            });
        }

        if (err.name === "ValidationError") {
            const errors = Object.values(err.errors).map((e) => e.message);
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                code: "VALIDATION_ERROR",
                errors,
                timestamp: new Date().toISOString(),
            });
        }

        if (err.name === "CastError") {
            return res.status(400).json({
                success: false,
                message: `Invalid ${err.path}: ${err.value}`,
                code: "CAST_ERROR",
                timestamp: new Date().toISOString(),
            });
        }

        return res.status(500).json({
            success: false,
            message: "Internal server error. Please try again later.",
            code: "INTERNAL_SERVER_ERROR",
            timestamp: new Date().toISOString(),
        });
    }
});

router.get("/lightWatts", ...catalogReadRoles, async (_req, res) => {
    try {
        const lightWatts = await LightWatts.find().lean();
        res.status(200).json(lightWatts);
    } catch {
        res.status(500).json({ message: "Could not load light variants." });
    }
});

router.patch("/lightWatts", isAuthenticated, requireRoles("Admin", "Component-parts-SK"), async (req, res) => {
    try {
        const { id, parts: requestParts, arithType } = req.body ?? {};
        const { date, error } = parseMovementDate(req.body?.date);
        if (error) return res.status(400).json({ success: false, message: error });

        if (typeof id !== "string" || !isObjectIdOrHexString(id)) {
            return res.status(400).json({
                success: false,
                message: !id ? "ID is required" : "Invalid ID format",
            });
        }

        if (!requestParts || typeof requestParts !== "object" || Array.isArray(requestParts)) {
            return res.status(400).json({
                success: false,
                message: "Parts object is required",
            });
        }

        const entries = Object.entries(requestParts);
        if (!entries.length) {
            return res.status(400).json({
                success: false,
                message: "At least one part quantity is required",
            });
        }

        if (!arithType || !["add", "subtract"].includes(arithType)) {
            return res.status(400).json({
                success: false,
                message: 'arithType must be either "add" or "subtract"',
            });
        }

        const parts = [];
        for (const [partsName, quantity] of entries) {
            if (quantity === "" || quantity === null || quantity === undefined) {
                return res.status(400).json({
                    success: false,
                    message: `Quantity is required for part "${partsName}"`,
                });
            }
            const parsedQuantity = Number(quantity);
            if (!Number.isFinite(parsedQuantity) || parsedQuantity < 0) {
                return res.status(400).json({
                    success: false,
                    message: parsedQuantity < 0
                        ? `Quantity cannot be negative for part "${partsName}"`
                        : `Invalid quantity for part "${partsName}": ${quantity}`,
                });
            }
            parts.push({ partsName, quantity: parsedQuantity });
        }

        if (!parts.some((part) => part.quantity > 0)) {
            return res.status(400).json({ success: false, message: "Enter at least one positive part quantity." });
        }
        const { before, updated, movementId } = await recordPartsMovement({ id, date, arithType, parts });

        res.status(200).json({
            success: true,
            message: `Parts ${arithType === "add" ? "added" : "subtracted"} successfully`,
            operation: arithType,
            date,
            movementId,
            data: updated,
            summary: {
                before: before.map((p) => ({
                    partsName: p.partsName,
                    quantity: p.quantity,
                })),
                operation: arithType,
                changedQuantity: parts.map((p) => ({
                    partsName: p.partsName,
                    [arithType]: p.quantity,
                })),
                after: updated.parts.map((p) => ({
                    partsName: p.partsName,
                    quantity: p.quantity,
                })),
            },
        });
    } catch (err) {
        if (err instanceof PartsMovementError) {
            return res.status(err.status).json({ success: false, message: err.message, ...err.details });
        }
        if (err.name === "CastError") {
            return res.status(400).json({
                success: false,
                message: "Invalid data type in request",
            });
        }

        if (err.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: Object.values(err.errors).map((e) => e.message),
            });
        }

        if (err.name === "MongoServerError" && err.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Duplicate key error",
            });
        }

        res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
});

router.patch("/productPriceUpdate", isAuthenticated, requireRoles("Admin"), async (req, res) => {
    try {
        const { productId, price } = req.body ?? {};
        if (typeof productId !== "string" || !isObjectIdOrHexString(productId)) {
            return res.status(400).json({ success: false, message: "Invalid product ID." });
        }
        const parsedPrice = Number(price);
        if (price === "" || price === null || price === undefined || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
            return res.status(400).json({ success: false, message: "Enter a valid non-negative price." });
        }

        const updateProduct = await LightWatts.findByIdAndUpdate(
            productId,
            { $set: { price: parsedPrice } },
            { returnDocument: "after", runValidators: true, lean: true }
        );
        if (!updateProduct) {
            return res.status(404).json({ success: false, message: "Product not found." });
        }

        res.status(200).json({
            success: true,
            updateProduct,
            updated: [{ _id: updateProduct._id, quantity: updateProduct.quantity, price: updateProduct.price }],
            message: "Price changed",
        });
    } catch {
        res.status(500).json({ success: false, message: "Could not update product price." });
    }
});

router.delete("/lightWatts/:id", isAuthenticated, requireRoles("Admin"), async (req, res) => {
    try {
        const wattsId = req.params.id;
        if (!isObjectIdOrHexString(wattsId)) {
            return res.status(400).json({ message: "Invalid LightWatts ID." });
        }

        const deletedWatts = await LightWatts.findByIdAndDelete(wattsId);
        if (!deletedWatts) {
            return res.status(404).json({
                message: "LightWatts record not found",
            });
        }

        res.status(200).json(deletedWatts);
    } catch {
        res.status(500).json({
            message: "Failed to delete lightWatts record",
        });
    }
});

export default router;
