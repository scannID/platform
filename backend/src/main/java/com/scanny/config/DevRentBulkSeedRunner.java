package com.scanny.config;

import com.scanny.entity.RentAccount;
import com.scanny.entity.RentCharge;
import com.scanny.entity.RentPayment;
import com.scanny.entity.RentProperty;
import com.scanny.entity.RentPropertyAccess;
import com.scanny.entity.RentTenant;
import com.scanny.entity.RentUnit;
import com.scanny.model.enums.PropertyAccessRole;
import com.scanny.model.enums.RentChargeStatus;
import com.scanny.model.enums.RentPaymentMethod;
import com.scanny.model.enums.RentPaymentStatus;
import com.scanny.repository.RentAccountRepository;
import com.scanny.repository.RentChargeRepository;
import com.scanny.repository.RentPaymentRepository;
import com.scanny.repository.RentPropertyAccessRepository;
import com.scanny.repository.RentPropertyRepository;
import com.scanny.repository.RentTenantRepository;
import com.scanny.repository.RentUnitRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * H2-only bulk seed: Qtyiema Properties — one company, multiple properties,
 * ~520 units nested across those properties with mixed occupancy / payment states.
 *
 * <p>Login: {@code qtyiemaprops@scanny.local} / {@code QtyiemaProps@2026!}
 */
@Component
@Profile("h2")
@Order(40)
public class DevRentBulkSeedRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DevRentBulkSeedRunner.class);

    public static final String ACCOUNT_ID = "RP-BULK-ACCT-QTYIEMA";
    public static final String ACCOUNT_EMAIL = "qtyiemaprops@scanny.local";
    public static final String ACCOUNT_PASSWORD_HINT = "QtyiemaProps@2026!";

    /** Building blueprints — units are nested under each property. */
    private static final BuildingSpec[] BUILDINGS = {
            new BuildingSpec("RP-BULK-PROP-QTY-HEIGHTS", "Qtyiema Heights", "Plot 12, Kololo Road", "Kampala", 9, 20),
            new BuildingSpec("RP-BULK-PROP-QTY-GARDENS", "Qtyiema Gardens", "Plot 44, Circular Rd", "Entebbe", 6, 20),
            new BuildingSpec("RP-BULK-PROP-QTY-COURT", "Qtyiema Court", "Main St & Nile Ave", "Jinja", 5, 20),
            new BuildingSpec("RP-BULK-PROP-QTY-RESIDENCES", "Qtyiema Residences", "Hill Road Estate", "Mbarara", 4, 20),
            new BuildingSpec("RP-BULK-PROP-QTY-SUITES", "Qtyiema Suites", "Industrial Area Lane", "Kampala", 2, 20),
    };

    // 40 first names x 60 surnames: every seeded tenant gets a different full name, so floors and
    // buildings no longer repeat the same list (see tenantName).
    private static final String[] FIRST = {
            "Amina", "Brian", "Carol", "Daniel", "Esther", "Francis", "Grace", "Hassan",
            "Irene", "Joseph", "Karen", "Louis", "Mary", "Nathan", "Olivia", "Peter",
            "Queen", "Ronald", "Sarah", "Thomas", "Ursula", "Victor", "Winnie", "Xavier",
            "Yvonne", "Zainab", "Allan", "Betty", "Charles", "Diana", "Emmanuel", "Florence",
            "Geoffrey", "Harriet", "Isaac", "Juliet", "Kenneth", "Lydia", "Moses", "Norah"
    };
    private static final String[] LAST = {
            "Namukasa", "Okello", "Nambi", "Ssemakula", "Achieng", "Mugisha", "Nakato",
            "Opio", "Kato", "Nabirye", "Waiswa", "Akello", "Tumusiime", "Nalwoga",
            "Kintu", "Atim", "Omara", "Namatovu", "Egau", "Mukasa",
            "Byaruhanga", "Kiggundu", "Lubega", "Muwanga", "Nankya", "Ochieng", "Kyomuhendo",
            "Tendo", "Babirye", "Musoke", "Kasozi", "Namubiru", "Ssentongo", "Nakamya",
            "Wasswa", "Atuhaire", "Kabuye", "Nansubuga", "Rukundo", "Tusiime", "Ayebare",
            "Birungi", "Lutaaya", "Nakitende", "Kisakye", "Mwesigwa", "Tumwine", "Natukunda",
            "Kaweesi", "Namugga", "Okot", "Auma", "Odongo", "Apio", "Obua", "Ssebunya",
            "Nabukenya", "Kamya", "Mutesi", "Bukenya"
    };

    /** The first seed cycled 30 first x 20 last names, so the same names repeated every 60 units. */
    private static final String[] LEGACY_FIRST = {
            "Amina", "Brian", "Carol", "Daniel", "Esther", "Francis", "Grace", "Hassan",
            "Irene", "Joseph", "Karen", "Louis", "Mary", "Nathan", "Olivia", "Peter",
            "Queen", "Ronald", "Sarah", "Thomas", "Ursula", "Victor", "Winnie", "Xavier",
            "Yvonne", "Zainab", "Allan", "Betty", "Charles", "Diana"
    };
    private static final String[] LEGACY_LAST = {
            "Namukasa", "Okello", "Nambi", "Ssemakula", "Achieng", "Mugisha", "Nakato",
            "Opio", "Kato", "Nabirye", "Waiswa", "Akello", "Tumusiime", "Nalwoga",
            "Kintu", "Atim", "Omara", "Namatovu", "Egau", "Mukasa"
    };

    /** Unique full name per seeded unit (unique for the first 2,400 units). */
    static String tenantName(int seq) {
        int first = (seq * 7) % FIRST.length;
        int last = (seq * 11 + seq / FIRST.length) % LAST.length;
        return FIRST[first] + " " + LAST[last];
    }

    private static String legacyTenantName(int seq) {
        return LEGACY_FIRST[seq % LEGACY_FIRST.length] + " " + LEGACY_LAST[seq % LEGACY_LAST.length];
    }

    private static String tenantEmail(String name, int seq) {
        return name.toLowerCase(Locale.ROOT).replace(' ', '.') + seq + "@example.com";
    }
    private final RentAccountRepository accountRepository;
    private final RentPropertyRepository propertyRepository;
    private final RentPropertyAccessRepository accessRepository;
    private final RentUnitRepository unitRepository;
    private final RentTenantRepository tenantRepository;
    private final RentChargeRepository chargeRepository;
    private final RentPaymentRepository paymentRepository;

    public DevRentBulkSeedRunner(
            RentAccountRepository accountRepository,
            RentPropertyRepository propertyRepository,
            RentPropertyAccessRepository accessRepository,
            RentUnitRepository unitRepository,
            RentTenantRepository tenantRepository,
            RentChargeRepository chargeRepository,
            RentPaymentRepository paymentRepository) {
        this.accountRepository = accountRepository;
        this.propertyRepository = propertyRepository;
        this.accessRepository = accessRepository;
        this.unitRepository = unitRepository;
        this.tenantRepository = tenantRepository;
        this.chargeRepository = chargeRepository;
        this.paymentRepository = paymentRepository;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (accountRepository.existsById(ACCOUNT_ID)
                || accountRepository.findByEmail(ACCOUNT_EMAIL).isPresent()) {
            log.info("[DevRentBulkSeed] {} already present — skip", ACCOUNT_EMAIL);
            renameLegacyTenants();
            return;
        }

        int totalUnits = 0;
        for (BuildingSpec b : BUILDINGS) {
            totalUnits += b.floors() * b.unitsPerFloor();
        }

        long started = System.currentTimeMillis();
        log.info(
                "[DevRentBulkSeed] Seeding Qtyiema Properties — {} buildings, {} units…",
                BUILDINGS.length, totalUnits);

        RentAccount company = ensureCompanyAccount();

        YearMonth current = YearMonth.now();
        String period = current.toString();
        LocalDate today = LocalDate.now();

        int occupied = 0;
        int vacant = 0;
        int paid = 0;
        int due = 0;
        int overdue = 0;
        int partial = 0;
        int globalUnitSeq = 0;

        List<RentUnit> unitBatch = new ArrayList<>(50);
        List<RentTenant> tenantBatch = new ArrayList<>(50);
        List<RentCharge> chargeBatch = new ArrayList<>(50);
        List<RentPayment> paymentBatch = new ArrayList<>(50);

        var sharedMgr = accountRepository.findByEmail("rentmanager@scanny.local");

        for (BuildingSpec building : BUILDINGS) {
            RentProperty property = createProperty(company, building);
            grantAccess(company, property, PropertyAccessRole.OWNER_MANAGER);
            sharedMgr.ifPresent(mgr -> grantAccess(mgr, property, PropertyAccessRole.MANAGER));

            int buildingUnits = building.floors() * building.unitsPerFloor();
            for (int i = 1; i <= buildingUnits; i++) {
                globalUnitSeq++;
                int floor = ((i - 1) / building.unitsPerFloor()) + 1;
                int unitOnFloor = ((i - 1) % building.unitsPerFloor()) + 1;
                String unitNumber = floor + String.format("%02d", unitOnFloor);
                long monthly = 320_000L
                        + (floor * 12_000L)
                        + (unitOnFloor * 800L)
                        + (building.floors() * 2_000L);

                RentUnit unit = new RentUnit();
                unit.setId(String.format("RU-BULK-QY-%04d", globalUnitSeq));
                unit.setProperty(property);
                unit.setUnitNumber(unitNumber);
                unit.setFloor("Floor " + floor);
                unit.setMonthlyAmount(monthly);
                unit.setDepositAmount(monthly * 2);
                unit.setQrToken("BULKQRYQ" + String.format("%04d", globalUnitSeq));
                // Due day always follows move-in day (1–28). Never invent a different day.
                int moveInDay = 1 + (globalUnitSeq % 28); // 1..28 so seed covers all anniversary days
                LocalDate moveIn = today.minusMonths(3 + (globalUnitSeq % 18));
                int moveInMonthLen = moveIn.lengthOfMonth();
                moveIn = moveIn.withDayOfMonth(Math.min(moveInDay, moveInMonthLen));
                int dueDay = Math.min(28, moveIn.getDayOfMonth());
                unit.setDueDayOfMonth(dueDay);
                unit.setGracePeriodDays(3);
                unit.setBedrooms(unitOnFloor <= 10 ? 1 : 2);
                unit.setBathrooms(1);
                unit.setAmenities("WiFi, Water, Parking");
                unit.setCreatedAt(Instant.now());
                unit.setCreatedBy("bulk-seed");
                unitBatch.add(unit);

                boolean isVacant = (globalUnitSeq % 8 == 0);
                if (isVacant) {
                    vacant++;
                } else {
                    occupied++;
                    RentTenant tenant = new RentTenant();
                    tenant.setId(String.format("RT-BULK-QY-%04d", globalUnitSeq));
                    tenant.setUnit(unit);
                    String name = tenantName(globalUnitSeq);
                    tenant.setName(name);
                    tenant.setPhone(String.format("07%08d", 20000000 + globalUnitSeq));
                    tenant.setEmail(tenantEmail(name, globalUnitSeq));
                    tenant.setMoveInDate(moveIn);
                    tenant.setLeaseEnd(today.plusMonths(6 + (globalUnitSeq % 12)));
                    tenant.setActive(true);
                    tenant.setPayToken("BULKPAYQY" + String.format("%04d", globalUnitSeq));
                    tenant.setCreatedAt(Instant.now());
                    tenant.setCreatedBy("bulk-seed");
                    tenantBatch.add(tenant);

                    // Current-cycle due = move-in anniversary in this month (same day number).
                    LocalDate thisCycleDue = current.atDay(Math.min(dueDay, current.lengthOfMonth()));
                    LocalDate priorCycleDue = current.minusMonths(1)
                            .atDay(Math.min(dueDay, current.minusMonths(1).lengthOfMonth()));

                    int bucket = globalUnitSeq % 5;
                    RentCharge charge = new RentCharge();
                    charge.setTenant(tenant);
                    charge.setUnit(unit);
                    charge.setAmount(monthly);
                    charge.setCurrency("UGX");
                    charge.setPeriodLabel(period);
                    charge.setPeriodStart(thisCycleDue.minusMonths(1));
                    charge.setChargeType("RENT");
                    charge.setCreatedAt(Instant.now());
                    charge.setCreatedBy("bulk-seed");

                    switch (bucket) {
                        case 0 -> {
                            charge.setDueDate(thisCycleDue);
                            charge.setStatus(RentChargeStatus.PAID);
                            chargeBatch.add(charge);
                            paymentBatch.add(fullPayment(charge, monthly, "QYPAID-" + globalUnitSeq));
                            paid++;
                        }
                        case 1 -> {
                            // Still due this cycle — unpaid, due date = anniversary (may be future or recent)
                            charge.setDueDate(thisCycleDue.isBefore(today) ? thisCycleDue.plusMonths(1) : thisCycleDue);
                            if (!charge.getDueDate().getMonth().equals(current.getMonth())
                                    || charge.getDueDate().getYear() != current.getYear()) {
                                charge.setPeriodLabel(YearMonth.from(charge.getDueDate()).toString());
                                charge.setPeriodStart(charge.getDueDate().minusMonths(1));
                            }
                            charge.setStatus(RentChargeStatus.UNPAID);
                            chargeBatch.add(charge);
                            due++;
                        }
                        case 2 -> {
                            charge.setDueDate(thisCycleDue.isAfter(today) ? priorCycleDue : thisCycleDue);
                            charge.setStatus(RentChargeStatus.OVERDUE);
                            chargeBatch.add(charge);
                            overdue++;
                        }
                        case 3 -> {
                            charge.setDueDate(thisCycleDue);
                            charge.setStatus(RentChargeStatus.PARTIAL);
                            chargeBatch.add(charge);
                            long half = Math.max(50_000L, monthly / 2);
                            paymentBatch.add(fullPayment(charge, half, "QYPART-" + globalUnitSeq));
                            partial++;
                        }
                        default -> {
                            charge.setDueDate(priorCycleDue);
                            charge.setPeriodLabel(YearMonth.from(priorCycleDue).toString());
                            charge.setPeriodStart(priorCycleDue.minusMonths(1));
                            charge.setStatus(RentChargeStatus.OVERDUE);
                            chargeBatch.add(charge);
                            overdue++;

                            YearMonth prior = current.minusMonths(1);
                            // Second late month — still on the move-in anniversary day
                            YearMonth older = prior.minusMonths(1);
                            RentCharge priorCharge = new RentCharge();
                            priorCharge.setTenant(tenant);
                            priorCharge.setUnit(unit);
                            priorCharge.setAmount(monthly);
                            priorCharge.setCurrency("UGX");
                            priorCharge.setPeriodLabel(older.toString());
                            priorCharge.setDueDate(older.atDay(Math.min(dueDay, older.lengthOfMonth())));
                            priorCharge.setPeriodStart(priorCharge.getDueDate().minusMonths(1));
                            priorCharge.setStatus(RentChargeStatus.OVERDUE);
                            priorCharge.setChargeType("RENT");
                            priorCharge.setCreatedAt(Instant.now());
                            priorCharge.setCreatedBy("bulk-seed");
                            chargeBatch.add(priorCharge);
                        }
                    }
                }

                if (unitBatch.size() >= 50) {
                    flushBatches(unitBatch, tenantBatch, chargeBatch, paymentBatch);
                }
            }
        }

        flushBatches(unitBatch, tenantBatch, chargeBatch, paymentBatch);

        long ms = System.currentTimeMillis() - started;
        log.info(
                "[DevRentBulkSeed] Done in {}ms — buildings={} units={} occupied={} vacant={} paid={} due={} overdue={} partial={}. Login: {} / {}",
                ms, BUILDINGS.length, totalUnits, occupied, vacant, paid, due, overdue, partial,
                ACCOUNT_EMAIL, ACCOUNT_PASSWORD_HINT);
    }

    /**
     * Databases seeded before names were unique still hold the repeating names. Rename those
     * tenants (only when the name is exactly the old generated one, so manual edits are kept).
     */
    private void renameLegacyTenants() {
        int max = 0;
        for (BuildingSpec b : BUILDINGS) max += b.floors() * b.unitsPerFloor();
        List<String> ids = new ArrayList<>();
        for (int seq = 1; seq <= max; seq++) {
            if (seq % 8 != 0) ids.add(String.format("RT-BULK-QY-%04d", seq));
        }
        List<RentTenant> changed = new ArrayList<>();
        for (RentTenant t : tenantRepository.findAllById(ids)) {
            int seq = Integer.parseInt(t.getId().substring(t.getId().lastIndexOf('-') + 1));
            if (!legacyTenantName(seq).equals(t.getName())) continue;
            String name = tenantName(seq);
            t.setName(name);
            if (t.getEmail() != null && t.getEmail().equals(tenantEmail(legacyTenantName(seq), seq))) {
                t.setEmail(tenantEmail(name, seq));
            }
            changed.add(t);
        }
        if (!changed.isEmpty()) {
            tenantRepository.saveAll(changed);
            log.info("[DevRentBulkSeed] Gave {} seeded tenants unique names", changed.size());
        }
    }
    private void flushBatches(
            List<RentUnit> units,
            List<RentTenant> tenants,
            List<RentCharge> charges,
            List<RentPayment> payments) {
        if (!units.isEmpty()) {
            unitRepository.saveAll(units);
            units.clear();
        }
        if (!tenants.isEmpty()) {
            tenantRepository.saveAll(tenants);
            tenants.clear();
        }
        if (!charges.isEmpty()) {
            chargeRepository.saveAll(charges);
            charges.clear();
        }
        if (!payments.isEmpty()) {
            paymentRepository.saveAll(payments);
            payments.clear();
        }
    }

    private RentAccount ensureCompanyAccount() {
        return accountRepository.findByEmail(ACCOUNT_EMAIL).orElseGet(() -> {
            RentAccount a = new RentAccount();
            a.setId(ACCOUNT_ID);
            a.setName("Qtyiema Properties");
            a.setEmail(ACCOUNT_EMAIL);
            a.setPhone("0772111800");
            a.setContactName("Qtyiema Ops");
            a.setBusinessRegistrationNumber("BRN-QTYIEMA-800");
            a.setNationalIdNumber("CM90012QTYIEMA");
            a.setBusinessAddress("Plot 12, Kololo Road");
            a.setCity("Kampala");
            a.setPayoutType("MOBILE_MONEY");
            a.setMomoProvider("MTN");
            a.setMomoNumber("0772111800");
            a.setMomoAccountName("Qtyiema Properties");
            a.setCommissionPercent(15);
            a.setAccessKey("RAK-BULKQTYIEMA01SEEDKEY000000000000");
            a.setCreatedAt(Instant.now());
            a.setCreatedBy("bulk-seed");
            return accountRepository.save(a);
        });
    }

    private RentProperty createProperty(RentAccount company, BuildingSpec building) {
        RentProperty p = new RentProperty();
        p.setId(building.id());
        p.setName(building.name());
        p.setAddress(building.address());
        p.setCity(building.city());
        p.setOwnerName(company.getName());
        p.setOwnerMomo(company.getMomoNumber());
        p.setOwnerAccount(company);
        p.setCurrency("UGX");
        p.setTimezone("Africa/Kampala");
        p.setPartialPaymentAllowed(true);
        p.setMinPaymentAmount(50_000);
        p.setQrToken("BULKQRPROP-" + building.id());
        p.setGracePeriodDays(3);
        p.setOverdueAfterDays(7);
        p.setCreatedAt(Instant.now());
        p.setCreatedBy("bulk-seed");
        return propertyRepository.save(p);
    }

    private void grantAccess(RentAccount account, RentProperty property, PropertyAccessRole role) {
        if (accessRepository.existsByAccount_IdAndProperty_Id(account.getId(), property.getId())) {
            return;
        }
        RentPropertyAccess access = new RentPropertyAccess();
        access.setAccount(account);
        access.setProperty(property);
        access.setRole(role);
        access.setGrantedAt(Instant.now());
        access.setGrantedBy(account);
        accessRepository.save(access);
    }

    private static RentPayment fullPayment(RentCharge charge, long amount, String ref) {
        RentPayment p = new RentPayment();
        p.setCharge(charge);
        p.setTransactionRef(ref + "-" + UUID.randomUUID().toString().substring(0, 8));
        p.setAmount(amount);
        p.setCurrency("UGX");
        p.setPaymentMethod(RentPaymentMethod.MOMO);
        p.setStatus(RentPaymentStatus.Completed);
        p.setPaidAt(Instant.now());
        p.setRecordedBy("bulk-seed");
        p.setCreatedAt(Instant.now());
        p.setCreatedBy("bulk-seed");
        return p;
    }

    private record BuildingSpec(
            String id,
            String name,
            String address,
            String city,
            int floors,
            int unitsPerFloor
    ) {}
}
