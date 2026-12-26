import bcrypt from "bcryptjs";
import { PrismaClient, type DepartmentUnit, type ZoneType } from "@prisma/client";

const prisma = new PrismaClient();

const categories = [
  ["Water, Plumbing & Drainage", "Droplets", "MEDIUM"],
  ["Electricity, Lighting & Power", "Zap", "HIGH"],
  ["Internet, Wi-Fi & Lab Equipment", "Wifi", "MEDIUM"],
  ["Buildings, Furniture & Offices", "Building2", "MEDIUM"],
  ["Hostel & Accommodation", "BedDouble", "MEDIUM"],
  ["Environment, Sanitation & Grounds", "Trees", "MEDIUM"],
  ["Security & Emergency Safety", "ShieldAlert", "CRITICAL"],
] as const;

const locations = [
  ["cive-lab-1", "INDOOR", "LAB", "Computer Lab Block", "Lab 1"],
  ["cive-lab-2", "INDOOR", "LAB", "Computer Lab Block", "Lab 2"],
  ["cive-lab-3", "INDOOR", "LAB", "Computer Lab Block", "Lab 3"],
  ["cive-lab-4", "INDOOR", "LAB", "Computer Lab Block", "Lab 4"],
  ["cive-lra-1", "INDOOR", "LECTURE_HALL", "CIVE Lecture Room Block A", "LR-A1"],
  ["cive-lrb-2", "INDOOR", "LECTURE_HALL", "CIVE Lecture Room Block B", "LR-B2"],
  ["cive-lrc-3", "INDOOR", "LECTURE_HALL", "CIVE Lecture Room Block C", "LR-C3"],
  ["cive-admin-principal", "INDOOR", "OFFICE", "CIVE Admin Block", "Principal Office Corridor"],
  ["cive-admin-reception", "INDOOR", "OFFICE", "CIVE Admin Block", "Reception and Registry"],
  ["cive-hod-office", "INDOOR", "OFFICE", "CIVE Admin Block", "Department Heads Corridor"],
  ["cive-library", "INDOOR", "OFFICE", "CIVE Library", "Main Reading Hall"],
  ["hostel-a-104", "INDOOR", "HOSTEL", "Hostel Block A", "Room 104"],
  ["hostel-b-204", "INDOOR", "HOSTEL", "Hostel Block B", "Room 204"],
  ["hostel-c-washroom-1", "INDOOR", "HOSTEL", "Hostel Block C", "Ground-Floor Washroom"],
  ["hostel-d-common-room", "INDOOR", "HOSTEL", "Hostel Block D", "Common Room"],
  ["cive-main-gate-road", "OUTDOOR", "OUTDOOR_PATH_ROAD", "CIVE - Main Gate Road", "Near Main Gate"],
  ["cive-chimwaga-road", "OUTDOOR", "OUTDOOR_PATH_ROAD", "CIVE - Chimwaga Connecting Road", "Near Streetlight Pole #4"],
  ["cive-hostel-walkway", "OUTDOOR", "OUTDOOR_PATH_ROAD", "CIVE - Hostel Walkway", "Behind Hostel Block C"],
  ["cive-cafeteria-surroundings", "OUTDOOR", "OUTDOOR_GROUNDS", "CIVE Cafeteria Surroundings", "Waste Collection Area"],
  ["cive-football-grounds", "OUTDOOR", "OUTDOOR_GROUNDS", "CIVE Sports Grounds", "North Perimeter"],
  ["cive-admin-garden", "OUTDOOR", "OUTDOOR_GROUNDS", "CIVE Admin Block Garden", "Flowerbed and Drainage"],
  ["cive-parking-area", "OUTDOOR", "OUTDOOR_GROUNDS", "CIVE Parking Area", "Student Parking Section"],
] as const;

const demoUsers = [
  ["T23-03-04512", "Asha Juma", "asha.juma@udom.ac.tz", "STUDENT", null],
  ["PF-EST-001", "Neema Mpandwa", "estates@cive.udom.ac.tz", "UNIT_HANDLER", "ESTATES"],
  ["PF-ICT-001", "Joseph Mrema", "ict@cive.udom.ac.tz", "UNIT_HANDLER", "ICT"],
  ["PF-WARD-001", "Zainabu Ally", "warden@cive.udom.ac.tz", "UNIT_HANDLER", "WARDEN"],
  ["PF-SEC-001", "Baraka Haule", "security@cive.udom.ac.tz", "UNIT_HANDLER", "SECURITY"],
  ["PF-ENV-001", "Halima Kimaro", "environment@cive.udom.ac.tz", "UNIT_HANDLER", "ENVIRONMENT"],
  ["PF-ADMIN-001", "Dr. Rehema Shaaban", "admin@cive.udom.ac.tz", "ADMIN", "ADMIN_OFFICE"],
] as const;

async function main() {
  await prisma.ticketHistory.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.routingRule.deleteMany();
  await prisma.location.deleteMany();
  await prisma.category.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash("CIVE@2026", 10);

  for (const [ssoId, fullName, email, role, departmentUnit] of demoUsers) {
    await prisma.user.create({
      data: { ssoId, fullName, email, passwordHash, role, departmentUnit },
    });
  }

  for (const [name, iconName, defaultPriority] of categories) {
    await prisma.category.create({
      data: { name, iconName, defaultPriority },
    });
  }

  for (const [qrCodeSlug, environmentType, zoneType, buildingOrZoneName, specificSpot] of locations) {
    await prisma.location.create({
      data: { qrCodeSlug, environmentType, zoneType, buildingOrZoneName, specificSpot },
    });
  }

  const categoryByName = new Map(
    (await prisma.category.findMany()).map((category) => [category.name, category]),
  );

  const rules: Array<[string, ZoneType, DepartmentUnit, number]> = [
    ["Internet, Wi-Fi & Lab Equipment", "LAB", "ICT", 24],
    ["Internet, Wi-Fi & Lab Equipment", "OFFICE", "ICT", 24],
    ["Internet, Wi-Fi & Lab Equipment", "ANY", "ICT", 48],
    ["Hostel & Accommodation", "HOSTEL", "WARDEN", 24],
    ["Hostel & Accommodation", "ANY", "WARDEN", 48],
    ["Water, Plumbing & Drainage", "HOSTEL", "WARDEN", 24],
    ["Water, Plumbing & Drainage", "LECTURE_HALL", "ESTATES", 48],
    ["Water, Plumbing & Drainage", "OFFICE", "ESTATES", 48],
    ["Water, Plumbing & Drainage", "OUTDOOR_PATH_ROAD", "ESTATES", 24],
    ["Water, Plumbing & Drainage", "ANY", "ESTATES", 48],
    ["Electricity, Lighting & Power", "HOSTEL", "WARDEN", 24],
    ["Electricity, Lighting & Power", "LECTURE_HALL", "ESTATES", 24],
    ["Electricity, Lighting & Power", "OFFICE", "ESTATES", 24],
    ["Electricity, Lighting & Power", "OUTDOOR_PATH_ROAD", "ESTATES", 24],
    ["Electricity, Lighting & Power", "ANY", "ESTATES", 48],
    ["Buildings, Furniture & Offices", "HOSTEL", "WARDEN", 48],
    ["Buildings, Furniture & Offices", "ANY", "ESTATES", 48],
    ["Environment, Sanitation & Grounds", "OUTDOOR_GROUNDS", "ENVIRONMENT", 24],
    ["Environment, Sanitation & Grounds", "OUTDOOR_PATH_ROAD", "ENVIRONMENT", 24],
    ["Environment, Sanitation & Grounds", "ANY", "ENVIRONMENT", 48],
    ["Security & Emergency Safety", "ANY", "SECURITY", 4],
  ];

  for (const [categoryName, zoneType, assignedUnit, slaHours] of rules) {
    const category = categoryByName.get(categoryName);
    if (!category) {
      throw new Error(`Missing category: ${categoryName}`);
    }
    await prisma.routingRule.create({
      data: {
        categoryId: category.id,
        zoneType,
        assignedUnit,
        slaHours,
      },
    });
  }

  console.log("Seeded CIVE categories, locations, routing rules, and demo accounts.");
  console.log("Demo password: CIVE@2026");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
