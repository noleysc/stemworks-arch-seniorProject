/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import test from "node:test";

import { businessToday } from "@/lib/dates";
import { prisma } from "@/lib/db";
import {
  bookServiceAppointment,
  cancelAppointment,
  collectAppointmentPayment,
  importMassageBookCsv,
  listAppointments,
  listSpaClients,
  rescheduleAppointment,
  spaAppointmentReport,
  updateAppointment,
} from "@/lib/experiences/appointments";

// Bookings must not be in the past, so use a week that starts 8 to 14 days from today.
const nextWeek = new Date(`${businessToday()}T00:00:00Z`);
nextWeek.setUTCDate(nextWeek.getUTCDate() + 7);
do nextWeek.setUTCDate(nextWeek.getUTCDate() + 1);
while (nextWeek.getUTCDay() !== 1);
const [monday, tuesday, wednesday, thursday, friday, sunday] = [0, 1, 2, 3, 4, 6].map((offset) =>
  new Date(nextWeek.getTime() + offset * 86_400_000).toISOString().slice(0, 10));

async function cleanupEmail(email: string) {
  await prisma.serviceAppointment.deleteMany({ where: { clientEmail: email } });
  await prisma.consentAudit.deleteMany({ where: { guest: { email } } });
  await prisma.businessCrmContact.deleteMany({ where: { guest: { email } } });
  await prisma.guestProfile.deleteMany({ where: { email } });
}

test("clients can book an individual spa service", async () => {
  const email = "casey-book@example.com";
  await cleanupEmail(email);

  const appointment = await bookServiceAppointment({
    serviceKey: "swedish-50",
    appointmentOn: tuesday,
    startsAtLabel: "2:00 PM",
    clientName: "Casey Client",
    clientEmail: email,
    clientPhone: "239-555-0300",
    notes: "Focus on shoulders",
    payLater: true,
  });

  assert.equal(appointment.serviceTitle, "50 min Swedish Massage");
  assert.equal(appointment.priceCents, 9000);
  assert.equal(appointment.status, "booked");
  assert.equal(appointment.paymentStatus, "unpaid");
  assert.match(appointment.confirmationCode ?? "", /^SA-\d{4}-/);

  const listed = await listAppointments({ from: tuesday, to: tuesday });
  assert.ok(listed.some((row) => row.id === appointment.id));

  await cleanupEmail(email);
});

test("paid public booking charges the card and marks the appointment paid", async () => {
  const email = "casey-pay@example.com";
  await cleanupEmail(email);

  const appointment = await bookServiceAppointment({
    serviceKey: "swedish-50",
    appointmentOn: monday,
    startsAtLabel: "4:00 PM",
    clientName: "Casey Pay",
    clientEmail: email,
    clientPhone: "239-555-0310",
    payment: {
      cardholderName: "Casey Pay",
      cardNumber: "4242424242424242",
      expMonth: 12,
      expYear: 2030,
      cvc: "123",
    },
  });

  assert.equal(appointment.paymentStatus, "paid");
  assert.equal(appointment.amountPaidCents, 9000);
  assert.equal(appointment.status, "confirmed");
  assert.equal(appointment.paymentLast4, "4242");
  assert.match(appointment.paymentRef ?? "", /^pay_demo_/);

  await cleanupEmail(email);
});

test("staff can reschedule, collect payment, complete, and cancel spa appointments", async () => {
  const email = "spa-lifecycle@example.com";
  await cleanupEmail(email);

  const booked = await bookServiceAppointment({
    serviceKey: "swedish-50",
    appointmentOn: wednesday,
    startsAtLabel: "10:00 AM",
    clientName: "Lifecycle Client",
    clientEmail: email,
    clientPhone: "239-555-0400",
    preferences: "Medium pressure",
    therapistLabel: "Tabatha",
    payLater: true,
  });

  const moved = await rescheduleAppointment(booked.id, {
    appointmentOn: thursday,
    startsAtLabel: "11:00 AM",
  });
  assert.equal(moved.appointmentOn, thursday);
  assert.equal(moved.startsAtLabel, "11:00 AM");

  const paid = await collectAppointmentPayment(booked.id, {
    kind: "deposit",
    method: "manual",
    amountCents: 2500,
  });
  assert.equal(paid.paymentStatus, "deposit");
  assert.equal(paid.amountPaidCents, 2500);
  assert.equal(paid.status, "confirmed");

  const completed = await updateAppointment(booked.id, {
    status: "completed",
    markConfirmationSent: true,
  });
  assert.equal(completed.status, "completed");
  assert.ok(completed.confirmationSentAt);

  const cancelled = await cancelAppointment(booked.id);
  assert.equal(cancelled.status, "cancelled");

  const clients = await listSpaClients("lifecycle");
  assert.ok(clients.some((client) => client.email === email));

  const report = await spaAppointmentReport({ from: wednesday, to: friday });
  assert.ok(report.totalAppointments >= 1);

  await cleanupEmail(email);
});

test("booking rejects overlapping appointments for the same therapist", async () => {
  const emailA = "overlap-a@example.com";
  const emailB = "overlap-b@example.com";
  const emailC = "overlap-c@example.com";
  await cleanupEmail(emailA);
  await cleanupEmail(emailB);
  await cleanupEmail(emailC);

  await bookServiceAppointment({
    serviceKey: "swedish-50",
    appointmentOn: monday,
    startsAtLabel: "1:00 PM",
    clientName: "First Client",
    clientEmail: emailA,
    clientPhone: "239-555-0500",
    therapistLabel: "Tabatha",
    payLater: true,
  });

  await assert.rejects(
    () =>
      bookServiceAppointment({
        serviceKey: "mini-20",
        appointmentOn: monday,
        startsAtLabel: "1:00 PM",
        clientName: "Second Client",
        clientEmail: emailB,
        clientPhone: "239-555-0501",
        therapistLabel: "Tabatha",
        payLater: true,
      }),
    /overlaps/i,
  );

  // Different therapist can take the same clock time.
  const other = await bookServiceAppointment({
    serviceKey: "mini-20",
    appointmentOn: monday,
    startsAtLabel: "1:00 PM",
    clientName: "Third Client",
    clientEmail: emailC,
    clientPhone: "239-555-0502",
    therapistLabel: "Morgan",
    payLater: true,
  });
  assert.equal(other.therapistLabel, "Morgan");

  await cleanupEmail(emailA);
  await cleanupEmail(emailB);
  await cleanupEmail(emailC);
});

test("Throwback Thursday cannot be booked on a non-Thursday", async () => {
  const email = "thursday-rule@example.com";
  await cleanupEmail(email);

  await assert.rejects(
    () =>
      bookServiceAppointment({
        serviceKey: "throwback-thursday",
        appointmentOn: tuesday,
        startsAtLabel: "10:00 AM",
        clientName: "Thursday Client",
        clientEmail: email,
        clientPhone: "239-555-0700",
        payLater: true,
      }),
    /thursday/i,
  );

  const ok = await bookServiceAppointment({
    serviceKey: "throwback-thursday",
    appointmentOn: thursday,
    startsAtLabel: "10:00 AM",
    clientName: "Thursday Client",
    clientEmail: email,
    clientPhone: "239-555-0700",
    payLater: true,
  });
  assert.equal(ok.serviceKey, "throwback-thursday");
  await cleanupEmail(email);
});

test("confirmation code lookup and day sheet group appointments", async () => {
  const email = "daysheet@example.com";
  await cleanupEmail(email);

  const booked = await bookServiceAppointment({
    serviceKey: "swedish-50",
    appointmentOn: tuesday,
    startsAtLabel: "9:00 AM",
    clientName: "Day Sheet Client",
    clientEmail: email,
    clientPhone: "239-555-0800",
    therapistLabel: "Tabatha",
    payLater: true,
  });

  const { getAppointmentByConfirmationCode, daySheet } = await import("@/lib/experiences/appointments");
  const found = await getAppointmentByConfirmationCode(booked.confirmationCode ?? "");
  assert.equal(found.id, booked.id);

  const sheet = await daySheet(tuesday);
  assert.ok(sheet.count >= 1);
  assert.ok(sheet.therapists.some((group) => group.therapistLabel === "Tabatha"));

  await cleanupEmail(email);
});

test("MassageBook CSV import creates spa appointments", async () => {
  const email = "import-client@example.com";
  await cleanupEmail(email);

  const csv = [
    "client_name,email,phone,service_key,date,time,price,status,notes,preferences,therapist",
    `Import Client,import-client@example.com,239-555-0600,swedish-50,${sunday},3:00 PM,90.00,booked,Neck,Soft,Tabatha`,
  ].join("\n");

  const result = await importMassageBookCsv(csv);
  assert.equal(result.created, 1);
  assert.equal(result.skipped, 0);

  const listed = await listAppointments({ from: sunday, to: sunday });
  assert.ok(listed.some((row) => row.clientEmail === email && row.therapistLabel === "Tabatha"));

  await cleanupEmail(email);
});
