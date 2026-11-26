function formatRightsShorthand(perm) {
  if (!perm) return '-';
  const parts = [];
  if (perm.viewChecked || perm.view_checked) parts.push('V');
  if (perm.createChecked || perm.create_checked) parts.push('C');
  if (perm.updateChecked || perm.update_checked) parts.push('U');
  if (perm.deleteChecked || perm.delete_checked) parts.push('D');
  return parts.length > 0 ? parts.join(', ') : '-';
}

function formatRightsText(perm) {
  if (!perm) return '-';
  const parts = [];
  if (perm.viewChecked || perm.view_checked) parts.push('View');
  if (perm.createChecked || perm.create_checked) parts.push('Create');
  if (perm.updateChecked || perm.update_checked) parts.push('Update');
  if (perm.deleteChecked || perm.delete_checked) parts.push('Delete');
  return parts.length > 0 ? parts.join(', ') : 'None';
}

function getRightsFlags(perm) {
  return {
    view: Boolean(perm?.viewChecked ?? perm?.view_checked),
    create: Boolean(perm?.createChecked ?? perm?.create_checked),
    update: Boolean(perm?.updateChecked ?? perm?.update_checked),
    delete: Boolean(perm?.deleteChecked ?? perm?.delete_checked),
  };
}

function countRights(perm) {
  const f = getRightsFlags(perm);
  return (f.view ? 1 : 0) + (f.create ? 1 : 0) + (f.update ? 1 : 0) + (f.delete ? 1 : 0);
}

function formatDelta(delta) {
  if (delta > 0) return `+${delta}`;
  if (delta < 0) return `${delta}`;
  return '0';
}

function normalizeText(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

function getRolePermsList(audit, roleName) {
  if (audit.rolePermissionsListMap && audit.rolePermissionsListMap.has(roleName)) {
    return audit.rolePermissionsListMap.get(roleName);
  }
  const map = audit.rolePermissionsMap?.get(roleName);
  if (map instanceof Map) {
    return Array.from(map.values());
  }
  return (audit.permissionsList || []).filter((p) => p.role === roleName);
}

function rightsSignature(p) {
  const f = getRightsFlags(p);
  return `${f.view ? 1 : 0}${f.create ? 1 : 0}${f.update ? 1 : 0}${f.delete ? 1 : 0}`;
}

function pairRolePermissions(masterPerms, actualPerms) {
  const mList = masterPerms.map((p, idx) => ({
    idx,
    perm: p,
    name: normalizeText(p.permissionName || p.permission_name),
    path: normalizeText(p.path),
    sig: rightsSignature(p),
  }));
  const aList = actualPerms.map((p, idx) => ({
    idx,
    perm: p,
    name: normalizeText(p.permissionName || p.permission_name),
    path: normalizeText(p.path),
    sig: rightsSignature(p),
  }));

  const mMatched = new Set();
  const aMatched = new Set();
  const pairs = [];

  // Pass 1a: exact (name, path, rights) in order so identical duplicates lock together first
  const aByExactAndSig = new Map();
  for (const a of aList) {
    const k = `${a.name.toLowerCase()}::${a.path}::${a.sig}`;
    if (!aByExactAndSig.has(k)) aByExactAndSig.set(k, []);
    aByExactAndSig.get(k).push(a);
  }

  for (const m of mList) {
    const k = `${m.name.toLowerCase()}::${m.path}::${m.sig}`;
    const queue = aByExactAndSig.get(k);
    if (queue && queue.length > 0) {
      const a = queue.shift();
      mMatched.add(m.idx);
      aMatched.add(a.idx);
      pairs.push({ master: m.perm, actual: a.perm, order: m.idx });
    }
  }

  // Pass 1b: remaining exact (name, path) in order
  const aByExact = new Map();
  for (const a of aList) {
    if (aMatched.has(a.idx)) continue;
    const k = `${a.name.toLowerCase()}::${a.path}`;
    if (!aByExact.has(k)) aByExact.set(k, []);
    aByExact.get(k).push(a);
  }

  for (const m of mList) {
    if (mMatched.has(m.idx)) continue;
    const k = `${m.name.toLowerCase()}::${m.path}`;
    const queue = aByExact.get(k);
    if (queue && queue.length > 0) {
      const a = queue.shift();
      mMatched.add(m.idx);
      aMatched.add(a.idx);
      pairs.push({ master: m.perm, actual: a.perm, order: m.idx });
    }
  }

  // Pass 2: remaining unmatched with same permission name (handles path changes like /cto/ -> /Capstone/)
  const aByName = new Map();
  for (const a of aList) {
    if (aMatched.has(a.idx)) continue;
    const k = a.name.toLowerCase();
    if (!aByName.has(k)) aByName.set(k, []);
    aByName.get(k).push(a);
  }

  for (const m of mList) {
    if (mMatched.has(m.idx)) continue;
    const k = m.name.toLowerCase();
    const queue = aByName.get(k);
    if (queue && queue.length > 0) {
      const a = queue.shift();
      mMatched.add(m.idx);
      aMatched.add(a.idx);
      pairs.push({ master: m.perm, actual: a.perm, order: m.idx });
    }
  }

  // Pass 3: remaining unmatched with same specific non-root path (handles renamed/truncated permission names)
  const aByPath = new Map();
  for (const a of aList) {
    if (aMatched.has(a.idx)) continue;
    if (!a.path || a.path === '/') continue;
    if (!aByPath.has(a.path)) aByPath.set(a.path, []);
    aByPath.get(a.path).push(a);
  }

  for (const m of mList) {
    if (mMatched.has(m.idx)) continue;
    if (!m.path || m.path === '/') continue;
    const queue = aByPath.get(m.path);
    if (queue && queue.length > 0) {
      const a = queue.shift();
      mMatched.add(m.idx);
      aMatched.add(a.idx);
      pairs.push({ master: m.perm, actual: a.perm, order: m.idx });
    }
  }

  // Remaining unmatched Master rows -> REMOVED
  for (const m of mList) {
    if (!mMatched.has(m.idx)) {
      pairs.push({ master: m.perm, actual: null, order: m.idx });
    }
  }

  // Remaining unmatched Actual rows -> ADDED
  for (const a of aList) {
    if (!aMatched.has(a.idx)) {
      pairs.push({ master: null, actual: a.perm, order: 100000 + a.idx });
    }
  }

  pairs.sort((x, y) => x.order - y.order);
  return pairs;
}

export function compareMasterWithActual(masterAudit, actualAudit) {
  const masterRolesMap = new Map();
  for (const r of masterAudit.roles || []) {
    masterRolesMap.set(r.trim().toLowerCase(), r);
  }

  const actualRolesMap = new Map();
  for (const r of actualAudit.roles || []) {
    actualRolesMap.set(r.trim().toLowerCase(), r);
  }

  const orderedRoleKeys = [];
  for (const r of masterAudit.roles || []) {
    const k = r.trim().toLowerCase();
    if (!orderedRoleKeys.includes(k)) orderedRoleKeys.push(k);
  }
  for (const r of actualAudit.roles || []) {
    const k = r.trim().toLowerCase();
    if (!orderedRoleKeys.includes(k)) orderedRoleKeys.push(k);
  }

  const roleSummaries = [];
  const allRows = [];
  const changedRows = [];

  let totalMasterPerms = 0;
  let totalActualPerms = 0;
  let totalMasterRights = 0;
  let totalActualRights = 0;
  let matchedRowsCount = 0;
  let changedRowsCount = 0;
  let addedRowsCount = 0;
  let removedRowsCount = 0;
  let pathChangedCount = 0;
  let rightsModifiedCount = 0;
  let rolesMatched = 0;
  let rolesChanged = 0;
  let rolesAdded = 0;
  let rolesRemoved = 0;

  for (const roleKey of orderedRoleKeys) {
    const masterRoleName = masterRolesMap.get(roleKey) || null;
    const actualRoleName = actualRolesMap.get(roleKey) || null;
    const displayRoleName = actualRoleName || masterRoleName;

    const masterPerms = masterRoleName ? getRolePermsList(masterAudit, masterRoleName) : [];
    const actualPerms = actualRoleName ? getRolePermsList(actualAudit, actualRoleName) : [];

    const mRightsTotal = masterPerms.reduce((s, p) => s + countRights(p), 0);
    const aRightsTotal = actualPerms.reduce((s, p) => s + countRights(p), 0);

    totalMasterPerms += masterPerms.length;
    totalActualPerms += actualPerms.length;
    totalMasterRights += mRightsTotal;
    totalActualRights += aRightsTotal;

    const pairs = pairRolePermissions(masterPerms, actualPerms);
    let roleMatched = 0;
    let roleChanged = 0;
    let roleAdded = 0;
    let roleRemoved = 0;
    let rolePathChanged = 0;
    let roleRightsModified = 0;
    const roleRows = [];

    pairs.forEach((pair, idx) => {
      const seq = idx + 1;
      const m = pair.master;
      const a = pair.actual;

      const masterPermName = m ? normalizeText(m.permissionName || m.permission_name) : '';
      const actualPermName = a ? normalizeText(a.permissionName || a.permission_name) : '';
      const nameChanged = Boolean(m && a && masterPermName !== actualPermName);
      const permissionName = nameChanged
        ? `${masterPermName} -> ${actualPermName}`
        : (actualPermName || masterPermName);
      const masterPath = m ? normalizeText(m.path) : '-';
      const actualPath = a ? normalizeText(a.path) : '-';

      const mFlags = m ? getRightsFlags(m) : null;
      const aFlags = a ? getRightsFlags(a) : null;

      let rowStatus = 'SAME';
      let changeType = 'SAME';
      let pathChanged = false;
      let viewChanged = false;
      let createChanged = false;
      let updateChanged = false;
      let deleteChanged = false;
      const diffs = [];

      if (!m && a) {
        rowStatus = 'ADDED';
        changeType = actualRoleName && !masterRoleName ? 'ROLE_ADDED' : 'ADDED';
        roleAdded++;
        addedRowsCount++;
        diffs.push(`New in software (${formatRightsText(a)})`);
      } else if (m && !a) {
        rowStatus = 'REMOVED';
        changeType = masterRoleName && !actualRoleName ? 'ROLE_REMOVED' : 'REMOVED';
        roleRemoved++;
        removedRowsCount++;
        diffs.push(`Missing in software (Master had ${formatRightsText(m)})`);
      } else {
        pathChanged = masterPath !== actualPath;
        viewChanged = mFlags.view !== aFlags.view;
        createChanged = mFlags.create !== aFlags.create;
        updateChanged = mFlags.update !== aFlags.update;
        deleteChanged = mFlags.delete !== aFlags.delete;

        if (nameChanged) {
          diffs.push(`Permission Name: ${masterPermName} -> ${actualPermName}`);
        }
        if (pathChanged) {
          diffs.push(`Path: ${masterPath || '(empty)'} -> ${actualPath || '(empty)'}`);
          rolePathChanged++;
          pathChangedCount++;
        }
        if (viewChanged) diffs.push(`View: ${mFlags.view ? 'Y' : '-'} -> ${aFlags.view ? 'Y' : '-'}`);
        if (createChanged) diffs.push(`Create: ${mFlags.create ? 'Y' : '-'} -> ${aFlags.create ? 'Y' : '-'}`);
        if (updateChanged) diffs.push(`Update: ${mFlags.update ? 'Y' : '-'} -> ${aFlags.update ? 'Y' : '-'}`);
        if (deleteChanged) diffs.push(`Delete: ${mFlags.delete ? 'Y' : '-'} -> ${aFlags.delete ? 'Y' : '-'}`);

        const rightsDiff = viewChanged || createChanged || updateChanged || deleteChanged;
        if (rightsDiff) {
          roleRightsModified++;
          rightsModifiedCount++;
        }

        if (nameChanged || pathChanged || rightsDiff) {
          rowStatus = 'CHANGED';
          if (pathChanged && rightsDiff) changeType = 'PATH_AND_RIGHTS_MODIFIED';
          else if (nameChanged && !pathChanged && !rightsDiff) changeType = 'NAME_CHANGED';
          else if (pathChanged) changeType = 'PATH_CHANGED';
          else changeType = 'RIGHTS_MODIFIED';
          roleChanged++;
          changedRowsCount++;
        } else {
          rowStatus = 'SAME';
          changeType = 'SAME';
          roleMatched++;
          matchedRowsCount++;
        }
      }

      const rowObj = {
        roleName: displayRoleName,
        seq,
        permissionName,
        masterPermName,
        actualPermName,
        nameChanged,
        masterPath,
        actualPath,
        masterView: mFlags ? (mFlags.view ? 'Y' : '-') : '-',
        actualView: aFlags ? (aFlags.view ? 'Y' : '-') : '-',
        masterCreate: mFlags ? (mFlags.create ? 'Y' : '-') : '-',
        actualCreate: aFlags ? (aFlags.create ? 'Y' : '-') : '-',
        masterUpdate: mFlags ? (mFlags.update ? 'Y' : '-') : '-',
        actualUpdate: aFlags ? (aFlags.update ? 'Y' : '-') : '-',
        masterDelete: mFlags ? (mFlags.delete ? 'Y' : '-') : '-',
        actualDelete: aFlags ? (aFlags.delete ? 'Y' : '-') : '-',
        masterRightsText: m ? formatRightsText(m) : '-',
        actualRightsText: a ? formatRightsText(a) : '-',
        pathChanged,
        viewChanged,
        createChanged,
        updateChanged,
        deleteChanged,
        rowStatus,
        changeType,
        changeDetails: diffs.length > 0 ? diffs.join(' | ') : 'Same as Master',
      };

      roleRows.push(rowObj);
      allRows.push(rowObj);
      if (rowStatus !== 'SAME') {
        changedRows.push(rowObj);
      }
    });

    let roleStatus = 'SAME';
    if (!masterRoleName && actualRoleName) {
      roleStatus = 'ROLE_ADDED';
      rolesAdded++;
      rolesChanged++;
    } else if (masterRoleName && !actualRoleName) {
      roleStatus = 'ROLE_REMOVED';
      rolesRemoved++;
      rolesChanged++;
    } else if (roleChanged > 0 || roleAdded > 0 || roleRemoved > 0) {
      roleStatus = 'CHANGED';
      rolesChanged++;
    } else {
      rolesMatched++;
    }

    roleSummaries.push({
      roleName: displayRoleName,
      masterPerms: masterPerms.length,
      actualPerms: actualPerms.length,
      masterRights: mRightsTotal,
      actualRights: aRightsTotal,
      rightsDelta: formatDelta(aRightsTotal - mRightsTotal),
      matchedCount: roleMatched,
      changedCount: roleChanged,
      addedCount: roleAdded,
      removedCount: roleRemoved,
      pathChangedCount: rolePathChanged,
      rightsModifiedCount: roleRightsModified,
      status: roleStatus,
      rows: roleRows,
    });
  }

  const totalChangesCount = changedRowsCount + addedRowsCount + removedRowsCount;
  const hasChanges = totalChangesCount > 0 || rolesAdded > 0 || rolesRemoved > 0;

  return {
    masterAudit,
    actualAudit,
    hasChanges,
    verdict: hasChanges ? 'CHANGES_FOUND' : 'NO_CHANGES_MATCH',
    stats: {
      totalRoles: roleSummaries.length,
      rolesMatched,
      rolesChanged,
      rolesAdded,
      rolesRemoved,
      totalMasterPerms,
      totalActualPerms,
      totalMasterRights,
      totalActualRights,
      totalRowsCompared: allRows.length,
      matchedRows: matchedRowsCount,
      changedRows: changedRowsCount,
      addedRows: addedRowsCount,
      removedRows: removedRowsCount,
      pathChangedRows: pathChangedCount,
      rightsModifiedRows: rightsModifiedCount,
      totalChangesCount,
    },
    roleSummaries,
    allRows,
    changedRows,
  };
}

export function compareTwoAudits(auditA, auditB, options = {}) {
  const { includeDateWise = true } = options;
  const rolesSet = new Set([...(auditA.roles || []), ...(auditB.roles || [])]);
  const allRoles = Array.from(rolesSet);

  const summaryDiffs = [];
  const detailedChanges = [];

  let totalAddedPerms = 0;
  let totalRemovedPerms = 0;
  let totalModifiedPerms = 0;
  let totalUnchangedPerms = 0;

  for (const roleName of allRoles) {
    const sumA = auditA.roleSummaryMap?.get(roleName) || { collectedPerms: 0, collectedRights: 0, status: 'MISSING' };
    const sumB = auditB.roleSummaryMap?.get(roleName) || { collectedPerms: 0, collectedRights: 0, status: 'MISSING' };

    const mapA = auditA.rolePermissionsMap?.get(roleName) || new Map();
    const mapB = auditB.rolePermissionsMap?.get(roleName) || new Map();

    const keys = new Set([...mapA.keys(), ...mapB.keys()]);
    let added = 0;
    let removed = 0;
    let modified = 0;
    let unchanged = 0;
    let newHighRisk = 0;

    for (const key of keys) {
      const pA = mapA.get(key);
      const pB = mapB.get(key);

      if (!pA && pB) {
        added++;
        totalAddedPerms++;
        const fB = getRightsFlags(pB);
        const riskChange = fB.delete ? 'NEW HIGH-RISK (Delete Granted)' : 'New Permission';
        if (fB.delete) newHighRisk++;
        detailedChanges.push({
          roleName,
          permissionName: pB.permissionName || pB.permission_name,
          path: pB.path || '',
          changeType: 'ADDED',
          previousRights: '-',
          newRights: formatRightsText(pB),
          details: `Added with rights: ${formatRightsText(pB)}`,
          riskChange,
        });
      } else if (pA && !pB) {
        removed++;
        totalRemovedPerms++;
        const fA = getRightsFlags(pA);
        detailedChanges.push({
          roleName,
          permissionName: pA.permissionName || pA.permission_name,
          path: pA.path || '',
          changeType: 'REMOVED',
          previousRights: formatRightsText(pA),
          newRights: '-',
          details: `Removed (previously: ${formatRightsText(pA)})`,
          riskChange: fA.delete ? 'High-Risk Revoked' : 'Permission Removed',
        });
      } else if (pA && pB) {
        const fA = getRightsFlags(pA);
        const fB = getRightsFlags(pB);
        const diffs = [];
        if (fA.view !== fB.view) diffs.push(`View: ${fA.view ? 'Y' : 'N'} -> ${fB.view ? 'Y' : 'N'}`);
        if (fA.create !== fB.create) diffs.push(`Create: ${fA.create ? 'Y' : 'N'} -> ${fB.create ? 'Y' : 'N'}`);
        if (fA.update !== fB.update) diffs.push(`Update: ${fA.update ? 'Y' : 'N'} -> ${fB.update ? 'Y' : 'N'}`);
        if (fA.delete !== fB.delete) diffs.push(`Delete: ${fA.delete ? 'Y' : 'N'} -> ${fB.delete ? 'Y' : 'N'}`);

        if (diffs.length > 0) {
          modified++;
          totalModifiedPerms++;
          let riskChange = 'Rights Modified';
          if (!fA.delete && fB.delete) {
            riskChange = 'NEW HIGH-RISK (Delete Granted)';
            newHighRisk++;
          } else if (fA.delete && !fB.delete) {
            riskChange = 'High-Risk Revoked';
          }
          detailedChanges.push({
            roleName,
            permissionName: pB.permissionName || pB.permission_name,
            path: pB.path || '',
            changeType: 'MODIFIED',
            previousRights: formatRightsText(pA),
            newRights: formatRightsText(pB),
            details: diffs.join('; '),
            riskChange,
          });
        } else {
          unchanged++;
          totalUnchangedPerms++;
        }
      }
    }

    const permsDelta = (sumB.collectedPerms || 0) - (sumA.collectedPerms || 0);
    const rightsDeltaNum = (sumB.collectedRights || 0) - (sumA.collectedRights || 0);

    let verdict = 'IDENTICAL';
    if (sumA.status === 'FAIL' && sumB.status === 'PASS') verdict = 'RESOLVED_PASS';
    else if (sumA.status === 'PASS' && sumB.status === 'FAIL') verdict = 'REGRESSED_FAIL';
    else if (rightsDeltaNum > 0) verdict = 'RIGHTS_EXPANDED';
    else if (rightsDeltaNum < 0) verdict = 'RIGHTS_RESTRICTED';
    else if (added > 0 || removed > 0 || modified > 0) verdict = 'MODIFIED';

    summaryDiffs.push({
      roleName,
      day1Perms: sumA.collectedPerms || 0,
      day2Perms: sumB.collectedPerms || 0,
      permsDelta: formatDelta(permsDelta),
      day1Rights: sumA.collectedRights || 0,
      day2Rights: sumB.collectedRights || 0,
      rightsDelta: formatDelta(rightsDeltaNum),
      added,
      removed,
      modified,
      unchanged,
      day1Status: sumA.status,
      day2Status: sumB.status,
      verdict,
      newHighRisk,
    });
  }

  const dateWiseData = includeDateWise ? generateDateWiseComparison([auditA, auditB]) : null;

  return {
    auditA,
    auditB,
    stats: {
      totalRoles: allRoles.length,
      totalAddedPerms,
      totalRemovedPerms,
      totalModifiedPerms,
      totalUnchangedPerms,
      totalChanges: totalAddedPerms + totalRemovedPerms + totalModifiedPerms,
    },
    summaryDiffs,
    detailedChanges,
    dateWiseData,
  };
}

export function generateDateWiseComparison(loadedAudits) {
  const audits = [...loadedAudits].sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
  const timelineSummary = [];
  const allRolesSet = new Set();
  const allPermKeys = new Set();
  let totalChangesCount = 0;

  for (const audit of audits) {
    for (const r of audit.roles || []) allRolesSet.add(r);
    for (const p of audit.permissionsList || []) {
      allPermKeys.add(`${p.permissionName || p.permission_name}::${p.path || ''}`);
    }
  }

  for (let i = 0; i < audits.length; i++) {
    const curr = audits[i];
    if (i === 0) {
      timelineSummary.push({
        changeDate: curr.auditDate || curr.timestamp,
        fileName: curr.fileName,
        added: 0,
        removed: 0,
        modified: 0,
        status: 'BASELINE',
        changes: [],
      });
      continue;
    }

    const prev = audits[i - 1];
    const diff = compareTwoAudits(prev, curr, { includeDateWise: false });
    const changes = diff.detailedChanges || [];
    totalChangesCount += changes.length;

    timelineSummary.push({
      changeDate: curr.auditDate || curr.timestamp,
      fileName: curr.fileName,
      added: diff.stats.totalAddedPerms,
      removed: diff.stats.totalRemovedPerms,
      modified: diff.stats.totalModifiedPerms,
      status: changes.length === 0 ? 'NO_CHANGES' : 'CHANGED',
      changes,
    });
  }

  return {
    audits,
    stats: {
      totalDates: audits.length,
      totalRoles: allRolesSet.size,
      totalPermissions: allPermKeys.size,
      totalChangesCount,
    },
    timelineSummary,
    ledgerData: generateMultiDayLedgerData(audits),
  };
}

export function generateMultiDayLedgerData(loadedAudits) {
  const audits = [...loadedAudits].sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
  const dates = audits.map((a) => a.auditDate || a.fileName);

  const timeline = audits.map((a) => {
    const totalPerms = (a.permissionsList || []).length;
    const totalRights = (a.permissionsList || []).reduce((acc, p) => acc + countRights(p), 0);
    const passRoles = (a.summaryList || []).filter((s) => s.status === 'PASS').length;
    const failRoles = (a.summaryList || []).filter((s) => s.status !== 'PASS').length;
    return {
      date: a.auditDate || a.fileName,
      fileName: a.fileName,
      totalRoles: (a.roles || []).length,
      totalPerms,
      totalRights,
      passRoles,
      failRoles,
    };
  });

  const allRoles = Array.from(new Set(audits.flatMap((a) => a.roles || [])));
  const roleTrend = allRoles.map((roleName) => {
    const rightsPerDate = audits.map((a) => a.roleSummaryMap?.get(roleName)?.collectedRights ?? 0);
    const baseline = rightsPerDate[0] ?? 0;
    const latest = rightsPerDate[rightsPerDate.length - 1] ?? 0;
    const delta = latest - baseline;
    const trend = delta > 0 ? 'INCREASED' : delta < 0 ? 'DECREASED' : 'STABLE';
    return {
      roleName,
      rightsPerDate,
      baseline,
      latest,
      delta: formatDelta(delta),
      trend,
    };
  });

  const permIndex = new Map();
  for (const audit of audits) {
    for (const [roleName, pMap] of (audit.rolePermissionsMap || new Map()).entries()) {
      for (const [key, perm] of pMap.entries()) {
        const composite = `${roleName}||${key}`;
        if (!permIndex.has(composite)) {
          permIndex.set(composite, {
            roleName,
            permissionName: perm.permissionName || perm.permission_name,
            path: perm.path || '',
            key,
          });
        }
      }
    }
  }

  const permissionsLedger = [];
  for (const meta of permIndex.values()) {
    const rightsByDate = audits.map((a) => {
      const p = a.rolePermissionsMap?.get(meta.roleName)?.get(meta.key);
      return p ? formatRightsShorthand(p) : 'MISSING';
    });

    const firstPerm = audits[0]?.rolePermissionsMap?.get(meta.roleName)?.get(meta.key);
    const lastPerm = audits[audits.length - 1]?.rolePermissionsMap?.get(meta.roleName)?.get(meta.key);

    let trend = 'STABLE';
    if (!firstPerm && lastPerm) trend = 'NEWLY_ADDED';
    else if (firstPerm && !lastPerm) trend = 'REVOKED';
    else if (firstPerm && lastPerm) {
      const c1 = countRights(firstPerm);
      const c2 = countRights(lastPerm);
      if (c2 > c1) trend = 'EXPANDED';
      else if (c2 < c1) trend = 'RESTRICTED';
      else if (formatRightsShorthand(firstPerm) !== formatRightsShorthand(lastPerm)) trend = 'MODIFIED';
    }

    permissionsLedger.push({
      roleName: meta.roleName,
      permissionName: meta.permissionName,
      path: meta.path,
      rightsByDate,
      trend,
    });
  }

  return {
    dates,
    timeline,
    roleTrend,
    permissionsLedger,
  };
}

export class ComparisonEngine {
  static compareMasterWithActual = compareMasterWithActual;
  static compareTwoAudits = compareTwoAudits;
  static generateDateWiseComparison = generateDateWiseComparison;
  static generateMultiDayLedgerData = generateMultiDayLedgerData;
}

export default ComparisonEngine;
