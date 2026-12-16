import assert from "node:assert/strict";

let denyAccess = false;
export function fixture(path, url, id, res) {
  const params = new URL(url, "https://forms.crm.dynamics.com").searchParams;
  const alex = path.includes(id(3));
  const user = alex ? id(3) : id(2);
  const unit = {
    "_businessunitid_value@OData.Community.Display.V1.FormattedValue":
      "North America",
  };
  if (path.includes("RetrieveCurrentOrganization("))
    return {
      Detail: {
        FriendlyName: "Northwind · Development",
        OrganizationId: id(9),
        EnvironmentId: id(25),
        TenantId: id(23),
        Geo: "NAM",
        OrganizationVersion: "9.2.25091.108",
        UniqueName: "northwind_dev",
      },
    };
  if (path.includes("/usersettingscollection("))
    return { uilanguageid: 1033, localeid: 1033, timezonecode: 35 };
  if (path.endsWith("/timezonedefinitions"))
    return { value: [{ userinterfacename: "(UTC−05:00) Eastern Time" }] };
  if (path.endsWith("RetrieveUserPrivileges()"))
    return {
      RolePrivileges: [
        { PrivilegeName: "prvReadContact", Depth: alex ? "Basic" : "Global" },
        { PrivilegeName: "prvWriteContact", Depth: alex ? "Local" : "Global" },
        { PrivilegeName: "prvReadAccount", Depth: "Global" },
      ],
    };
  if (path.endsWith("systemuserroles_association"))
    return {
      value: [
        { name: "Basic User", roleid: id(57), ...unit },
        ...Array.from({ length: 3 }, (_, i) => ({
          name: (alex
            ? ["Salesperson", "Sales Insights", "Contact Manager"]
            : ["System Customizer", "Sales Manager", "Support Lead"])[i],
          roleid: id((alex ? 11 : 14) + i),
          ...unit,
        })),
      ],
    };
  if (path.endsWith("teammembership_association"))
    return {
      value: [
        {
          name: alex ? "Marketing" : "Development",
          teamid: id(alex ? 29 : 30),
          teamtype: 0,
          ...unit,
        },
      ],
    };
  if (
    path.includes("/systemusers(") &&
    path.includes("RetrievePrincipalAccess(")
  ) {
    if (denyAccess) {
      res.statusCode = 403;
      return { error: { message: "Synthetic denial" } };
    }
    assert.deepEqual(JSON.parse(params.get("@target")), {
      "@odata.id": "contacts(" + id(1) + ")",
    });
    return {
      AccessRights: alex
        ? "ReadAccess"
        : "ReadAccess, WriteAccess, AppendAccess, AppendToAccess, ShareAccess",
    };
  }
  if (path.endsWith("/systemusers(" + user + ")"))
    return {
      systemuserid: user,
      fullname: alex ? "Alex Morgan" : "Jamie West",
      internalemailaddress: alex ? "alex@example.test" : "jamie@example.test",
      azureactivedirectoryobjectid: id(33),
      jobtitle: "Platform engineer",
      domainname: "jwest@example.test",
      isdisabled: false,
      ...unit,
      "accessmode@OData.Community.Display.V1.FormattedValue": "Read-Write",
      "_parentsystemuserid_value@OData.Community.Display.V1.FormattedValue":
        "Avery Evans",
    };
  if (path.endsWith("/contacts"))
    return { value: [{ contactid: id(41), fullname: "Lily Miller" }] };
  if (path.endsWith("/contacts(" + id(41) + ")"))
    return {
      contactid: id(41),
      fullname: "Lily Miller",
      emailaddress1: "lily@example.test",
      mobilephone: "555 0102",
      donotemail: true,
      "donotemail@OData.Community.Display.V1.FormattedValue": "Do Not Allow",
      numberofchildren: 0,
      statecode: 0,
      statuscode: 0,
      interests: "1",
    };
  if (path.endsWith("/asyncoperations") || path.endsWith("/plugintracelogs")) {
    const trace = path.endsWith("/plugintracelogs");
    assert.doesNotMatch(params.get("$select"), /secureconfiguration|profile/);
    const values = Array.from({ length: 10 }, (_, i) => {
      const table = ["contact", "account", "lead", "opportunity"][i % 4],
        message = i % 2 ? "Create" : "Update";
      const base = {
        createdon: new Date(
          Date.UTC(2026, 11, 17, 10, 32 - 2 * i),
        ).toISOString(),
        correlationid: id(70 + i),
        messagename: message,
      };
      return trace
        ? {
            ...base,
            typename:
              "Northwind." +
              [
                "ValidateContact",
                "SyncAccount",
                "QualifyLead",
                "RollupRevenue",
              ][i % 4],
            plugintracelogid: id(90 + i),
            primaryentity: table,
            performanceexecutionduration: 218 + i * 13,
            depth: 1,
            "mode@OData.Community.Display.V1.FormattedValue": "Asynchronous",
            exceptiondetails:
              i % 4
                ? null
                : "InvalidPluginExecutionException: Email domain is missing.",
            messageblock:
              "[01] Enter ValidateContact\n[02] Read preferred channel\n[03] Validate input",
            requestid: id(32 + i),
            pluginstepid: id(42 + i),
          }
        : {
            ...base,
            name: [
              "Update customer profile",
              "Enrich account details",
              "Score new leads",
              "Recalculate revenue",
            ][i % 4],
            asyncoperationid: id(50 + i),
            primaryentitytype: table,
            statuscode: [31, 30, 20, 10][i % 4],
            friendlymessage:
              i % 4 ? null : "Validation failed for the primary email address.",
            "_ownerid_value@OData.Community.Display.V1.FormattedValue":
              "Jamie West",
            "operationtype@OData.Community.Display.V1.FormattedValue":
              "Workflow",
            startedon: base.createdon,
          };
    });
    const f = params.get("$filter") || "";
    return {
      value: values.filter(
        (v) =>
          (!f.includes("correlationid eq") || f.includes(v.correlationid)) &&
          (!f.includes("exceptiondetails ne null") || v.exceptiondetails),
      ),
    };
  }
}

export async function testAdmin({
  page,
  inspect,
  click,
  snap,
  within,
  ready,
  popup,
}) {
  await popup();
  await click(".launcher-tabs button:last-child");
  await snap("admin-ru");
  await inspect("environment");
  const press = async (selector) => {
    await ready(selector);
    await within(
      "this.querySelector(" + JSON.stringify(selector) + ").click()",
    );
    await page.waitForTimeout(90);
  };
  const nav = (tool) => press("[data-nav=" + tool + "]");
  const shot = async (name) => {
    await page.waitForTimeout(150);
    await page.screenshot({ path: "docs/images/" + name + "-ru.png" });
  };
  await ready(".ad-hero");
  assert.match(await within("this.textContent"), /northwind_dev/);
  await shot("environment");
  await nav("jobs");
  await ready(".ad-log-detail h2");
  await shot("jobs");
  await press(".ad-log-detail .ad-line button:last-child");
  await ready(".ad-event");
  assert.equal(await within("this.querySelectorAll('.ad-event').length"), 1);
  await nav("traces");
  await ready(".ad-event:nth-child(2)");
  await shot("traces");
  await nav("user");
  await ready(".ad-facts");
  assert.match(await within("this.textContent"), /Platform engineer/);
  await shot("user");
  await press("[data-part=teams]");
  await ready(".ad-facts");
  assert.match(await within("this.textContent"), /Development/);
  await nav("users");
  await press(".ad-picker:nth-child(2)>button");
  await press(".ad-pop button");
  await ready(".ad-diff tbody tr");
  assert.equal(await within("this.querySelectorAll('tbody tr').length"), 6);
  await shot("users");
  await press("[data-part=privileges]");
  await ready(".ad-diff tbody tr");
  assert.match(await within("this.textContent"), /prvWriteContact/);
  await nav("access");
  await ready(".ad-rights");
  assert.equal(
    await within(
      "this.querySelector('[data-right=WriteAccess]').dataset.granted",
    ),
    "true",
  );
  await shot("access");
  await press(".ad-picker>button");
  await press(".ad-pop button");
  await ready("[data-right=WriteAccess][data-granted=false]");
  denyAccess = true;
  await press(".ad-title button");
  await ready(".ad-notice[role=alert]");
  assert.match(await within("this.textContent"), /HTTP 403/);
  assert.equal(await within("this.querySelectorAll('[data-right]').length"), 0);
  denyAccess = false;
  await nav("compare");
  await press(".ad-picker>button");
  await page.keyboard.type("Lily");
  await press(".ad-pop button");
  await ready(".ad-diff tbody tr");
  assert.match(await within("this.textContent"), /lily@example.test/);
  await shot("compare");
  await page.keyboard.press("Escape");
  await page
    .locator("#dv-workbench-inspector")
    .waitFor({ state: "detached", timeout: 3000 });
  console.log(
    "All seven admin tools passed with correlated logs, scoped access and comparisons",
  );
}
