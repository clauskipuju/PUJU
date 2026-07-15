import {
  TextField,
  Grid,
  MenuItem,
  Paper,
  Typography,
} from "@mui/material";

export default function HouseForm({
  title,
  setTitle,
  type,
  setType,
  location,
  setLocation,
  price,
  setPrice,
  rooms,
  setRooms,
  description,
  setDescription,
}) {
  return (
    <Paper sx={{ p: 3 }}>
      <Typography variant="h5" mb={3}>
        Taarifa za Nyumba
      </Typography>

      <Grid container spacing={2}>

        <Grid item xs={12}>
          <TextField
            fullWidth
            label="Jina la Nyumba"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Grid>

        <Grid item xs={12}>
          <TextField
            fullWidth
            select
            label="Aina ya Nyumba"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <MenuItem value="Single Room">Single Room</MenuItem>
            <MenuItem value="Self Contained">Self Contained</MenuItem>
            <MenuItem value="Apartment">Apartment</MenuItem>
            <MenuItem value="Business Premises">Business Premises</MenuItem>
          </TextField>
        </Grid>

        <Grid item xs={12}>
          <TextField
            fullWidth
            label="Location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </Grid>

        <Grid item xs={6}>
          <TextField
            fullWidth
            type="number"
            label="Bei (TZS)"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </Grid>

        <Grid item xs={6}>
          <TextField
            fullWidth
            type="number"
            label="Vyumba"
            value={rooms}
            onChange={(e) => setRooms(e.target.value)}
          />
        </Grid>

        <Grid item xs={12}>
          <TextField
            fullWidth
            multiline
            rows={4}
            label="Maelezo ya Nyumba"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Grid>

      </Grid>
    </Paper>
  );
}