import { Grid, Card, CardContent, Typography } from "@mui/material";

export default function DashboardHome() {
  return (
    <>
      <Typography variant="h4" gutterBottom>
        Karibu Mmiliki 👋
      </Typography>

      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Card>
            <CardContent>
              <Typography variant="h4">12</Typography>
              <Typography>Nyumba Zangu</Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 3 }}>
          <Card>
            <CardContent>
              <Typography variant="h4">5</Typography>
              <Typography>Maombi Mapya</Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 3 }}>
          <Card>
            <CardContent>
              <Typography variant="h4">8</Typography>
              <Typography>Zilizopangishwa</Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 3 }}>
          <Card>
            <CardContent>
              <Typography variant="h4">TZS 4.2M</Typography>
              <Typography>Mapato ya Mwezi</Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </>
  );
}