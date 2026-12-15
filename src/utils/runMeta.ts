/** History uses the checked-out ref. PR-aware callers can supply the head branch. */
export function resolveGitMeta(headRef?: string) {
  const env = process.env;
  return {
    branch: env.BRANCH_NAME || headRef || env.GITHUB_REF_NAME || env.GIT_BRANCH
      || env.CI_COMMIT_BRANCH || env.BUILD_SOURCEBRANCHNAME || undefined,
    commit: (env.GIT_COMMIT || env.GITHUB_SHA || env.CI_COMMIT_SHA || env.BUILD_SOURCEVERSION)
      ?.slice(0, 8),
  };
}

export function resolveRunMeta() {
  const env = process.env;
  return {
    ...resolveGitMeta(env.GITHUB_HEAD_REF),
    runNumber: env.GITHUB_RUN_NUMBER || env.CI_PIPELINE_IID || env.BUILD_BUILDNUMBER,
  };
}
