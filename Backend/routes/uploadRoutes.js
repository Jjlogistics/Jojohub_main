import express from "express";
import upload from "../middlewares/uploadMiddleware.js";
import { uploadFile } from "../controllers/uploadController.js";

const Router = express.Router();

Router.route("/upload")
  .post(
    upload.single("file"),
    uploadFile
  );

export default Router;