import {
  Card,
  CardContent,
  CardMedia,
  Typography,
  Button,
  Stack,
} from "@mui/material";

export default function HouseCard({ house }) {
  return (
    <Card
      sx={{
        maxWidth: 350,
        borderRadius: 3,
        boxShadow: 3,
      }}
    >
      <CardMedia
        component="img"
        height="220"
        image={
          house.image ||
          "https://via.placeholder.com/400x250?text=No+Image"
        }
        alt={house.title}
      />

      <CardContent>
        <Typography variant="h6" fontWeight="bold">
          {house.title}
        </Typography>

        <Typography color="text.secondary">
          📍 {house.location}
        </Typography>

        <Typography
          variant="h6"
          color="primary"
          sx={{ mt: 1 }}
        >
          TZS {Number(house.price).toLocaleString()}
        </Typography>

        <Typography sx={{ mt: 1 }}>
          🛏 {house.rooms} Rooms
        </Typography>

        <Stack
          direction="row"
          spacing={1}
          sx={{ mt: 2 }}
        >
          <Button
            variant="contained"
            fullWidth
          >
            View
          </Button>

          <Button
            variant="outlined"
            color="success"
            fullWidth
          >
            WhatsApp
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}