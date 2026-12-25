import { Router, type IRouter } from "express";
import { castFor, getCharacters } from "../lib/engine";

const router: IRouter = Router();

router.get("/characters", (req, res): void => {
  const originals = req.query["cast"] === "originals" || castFor({ players: [] }) === "originals";
  res.json(getCharacters(originals ? "originals" : "anime"));
});

export default router;
