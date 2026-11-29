import User from "../models/User.js";
import jwt from "jsonwebtoken";
import { initializeLabProgress } from "../utils/initializeLabProgress.js";

const router = express.Router();

router.post("/register", registerUser);
router.post("/login", loginUser);

export default router;