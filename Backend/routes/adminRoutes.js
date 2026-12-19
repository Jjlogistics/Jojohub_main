import express from "express";
import auth from "../middlewares/auth.js";
import admin from "../middlewares/adminMiddleware.js";
import {
    createAdminProduct,
    deleteAdminProduct,
    deleteAdminUser,
    getAdminOrders,
    getAdminOverview,
    getAdminProducts,
    getAdminUsers,
    importAliExpressProduct,
    updateAdminOrder,
    updateAdminProduct,
    updateAdminUser,
} from "../controllers/adminController.js";

const router = express.Router();
router.use(auth, admin);

router.get("/overview", getAdminOverview);
router.route("/products")
    .get(getAdminProducts)
    .post(createAdminProduct);
router.post("/products/import", importAliExpressProduct);
router.route("/products/:id")
    .patch(updateAdminProduct)
    .delete(deleteAdminProduct);
router.get("/orders", getAdminOrders);
router.patch("/orders/:id", updateAdminOrder);
router.get("/users", getAdminUsers);
router.patch("/users/:id", updateAdminUser);
router.delete("/users/:id", deleteAdminUser);

export default router;
