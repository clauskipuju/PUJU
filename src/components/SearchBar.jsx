import {
  Box,
  TextField,
  MenuItem,
  Button,
} from "@mui/material";

export default function SearchBar({
  region,
  setRegion,
  budget,
  setBudget,
}) {
  return (
    <Box
      sx={{
        display: "flex",
        gap: 2,
        flexWrap: "wrap",
        justifyContent: "center",
        mt: 3,
      }}
    >
      <TextField
        select
        label="Mkoa"
        value={region}
        onChange={(e) => setRegion(e.target.value)}
        sx={{ minWidth: 220 }}
      >
        <MenuItem value="">Mikoa Yote</MenuItem>
        <MenuItem value="Dar es Salaam">Dar es Salaam</MenuItem>
        <MenuItem value="Arusha">Arusha</MenuItem>
        <MenuItem value="Dodoma">Dodoma</MenuItem>
        <MenuItem value="Mbeya">Mbeya</MenuItem>
        <MenuItem value="Mwanza">Mwanza</MenuItem>
      </TextField>

      <TextField
        label="Bajeti"
        type="number"
        value={budget}
        onChange={(e) => setBudget(e.target.value)}
      />

      <Button
        variant="contained"
        size="large"
      >
        🔍 Tafuta
      </Button>
    </Box>
  );
}